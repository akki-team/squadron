use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

pub const RATE: u32 = 16_000;

#[derive(Serialize)]
pub struct Input {
    pub id: String,
    pub name: String,
}

pub fn inputs() -> Vec<Input> {
    let host = cpal::default_host();
    let Ok(devices) = host.input_devices() else {
        return Vec::new();
    };
    devices
        .filter_map(|device| {
            let id = device.id().ok()?.to_string();
            if id.starts_with("alsa:") && !id.starts_with("alsa:sysdefault:") {
                return None;
            }
            let name = device
                .description()
                .map(|d| d.name().trim().trim_end_matches(',').to_string())
                .unwrap_or_else(|_| id.clone());
            Some(Input { id, name })
        })
        .collect()
}

pub struct Capture {
    stop: mpsc::Sender<()>,
    done: JoinHandle<Vec<f32>>,
    tap: Tap,
}

#[derive(Clone)]
pub struct Tap {
    recording: Arc<Recording>,
    rate: u32,
}

impl Tap {
    pub fn since(&self, from: usize) -> Vec<f32> {
        let start = (from as f64 * self.rate as f64 / RATE as f64) as usize;
        let samples = self.recording.samples.lock().unwrap();
        resample(&samples[start.min(samples.len())..], self.rate)
    }
}

struct Recording {
    samples: Mutex<Vec<f32>>,
    peak: AtomicU32,
}

impl Capture {
    pub fn start(device: &str, level: impl Fn(f32) + Send + 'static) -> Result<Self, String> {
        let (stop, stopped) = mpsc::channel();
        let (ready, started) = mpsc::channel();
        let device = device.to_string();
        let done = std::thread::spawn(move || {
            let recording = Arc::new(Recording {
                samples: Mutex::new(Vec::new()),
                peak: AtomicU32::new(0),
            });
            let (stream, rate) = match open(&device, recording.clone()) {
                Ok(opened) => opened,
                Err(e) => {
                    let _ = ready.send(Err(e));
                    return Vec::new();
                }
            };
            let _ = ready.send(Ok(Tap {
                recording: recording.clone(),
                rate,
            }));
            while let Err(mpsc::RecvTimeoutError::Timeout) =
                stopped.recv_timeout(Duration::from_millis(50))
            {
                level(f32::from_bits(recording.peak.swap(0, Ordering::Relaxed)));
            }
            drop(stream);
            let samples = std::mem::take(&mut *recording.samples.lock().unwrap());
            resample(&samples, rate)
        });
        match started.recv() {
            Ok(Ok(tap)) => Ok(Self { stop, done, tap }),
            Ok(Err(e)) => Err(e),
            Err(_) => Err("The microphone stopped".into()),
        }
    }

    pub fn tap(&self) -> Tap {
        self.tap.clone()
    }

    pub fn finish(self) -> Vec<f32> {
        let _ = self.stop.send(());
        self.done.join().unwrap_or_default()
    }
}

fn open(device: &str, recording: Arc<Recording>) -> Result<(cpal::Stream, u32), String> {
    let host = cpal::default_host();
    let device = match device {
        "" => host.default_input_device(),
        id => id.parse().ok().and_then(|id| host.device_by_id(&id)),
    }
    .ok_or("No microphone found")?;
    let config = device.default_input_config().map_err(|e| e.to_string())?;
    let rate = config.sample_rate();
    let channels = config.channels() as usize;
    let format = config.sample_format();
    let config: cpal::StreamConfig = config.into();
    let stream = match format {
        SampleFormat::F32 => build::<f32>(&device, &config, channels, recording),
        SampleFormat::I16 => build::<i16>(&device, &config, channels, recording),
        SampleFormat::I32 => build::<i32>(&device, &config, channels, recording),
        SampleFormat::U16 => build::<u16>(&device, &config, channels, recording),
        SampleFormat::I8 => build::<i8>(&device, &config, channels, recording),
        SampleFormat::U8 => build::<u8>(&device, &config, channels, recording),
        other => return Err(format!("Unsupported microphone format: {other}")),
    }?;
    stream.play().map_err(|e| e.to_string())?;
    Ok((stream, rate))
}

fn build<T>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    channels: usize,
    recording: Arc<Recording>,
) -> Result<cpal::Stream, String>
where
    T: SizedSample,
    f32: FromSample<T>,
{
    device
        .build_input_stream(
            *config,
            move |data: &[T], _: &_| {
                let mut peak = 0f32;
                let mut samples = recording.samples.lock().unwrap();
                for frame in data.chunks(channels.max(1)) {
                    let mono = frame.iter().map(|s| s.to_sample::<f32>()).sum::<f32>()
                        / frame.len() as f32;
                    peak = peak.max(mono.abs());
                    samples.push(mono);
                }
                let _ = recording
                    .peak
                    .fetch_max(peak.min(1.0).to_bits(), Ordering::Relaxed);
            },
            |e| log::warn!("Microphone: {e}"),
            None,
        )
        .map_err(|e| e.to_string())
}

pub fn resample(samples: &[f32], rate: u32) -> Vec<f32> {
    if rate == RATE || samples.is_empty() {
        return samples.to_vec();
    }
    let step = rate as f64 / RATE as f64;
    let len = (samples.len() as f64 / step) as usize;
    (0..len)
        .map(|i| {
            let at = i as f64 * step;
            let j = at as usize;
            let next = samples.get(j + 1).copied().unwrap_or(samples[j]);
            samples[j] + (next - samples[j]) * (at - j as f64) as f32
        })
        .collect()
}

pub fn wav(samples: &[f32]) -> Vec<u8> {
    let data = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&RATE.to_le_bytes());
    out.extend_from_slice(&(RATE * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data.to_le_bytes());
    for s in samples {
        out.extend_from_slice(&((s.clamp(-1.0, 1.0) * i16::MAX as f32) as i16).to_le_bytes());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resamples_to_sixteen_kilohertz() {
        let second: Vec<f32> = (0..48_000).map(|i| (i % 3) as f32).collect();
        assert_eq!(resample(&second, 48_000).len(), 16_000);
        assert_eq!(resample(&second[..160], 16_000).len(), 160);
        assert_eq!(resample(&[0.0, 1.0], 8_000), vec![0.0, 0.5, 1.0, 1.0]);
    }

    #[test]
    fn writes_a_mono_wav() {
        let file = wav(&[0.0, 1.0, -1.0]);
        assert_eq!(file.len(), 44 + 6);
        assert_eq!(&file[..4], b"RIFF");
        assert_eq!(u32::from_le_bytes(file[24..28].try_into().unwrap()), RATE);
        assert_eq!(i16::from_le_bytes([file[46], file[47]]), i16::MAX);
    }
}
