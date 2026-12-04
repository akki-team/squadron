import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./projects.svelte", () => ({ projects: { list: [] } }));

let stored: Record<string, string> = {};
vi.stubGlobal("localStorage", {
  getItem: (key: string) => stored[key] ?? null,
  setItem: () => {},
  removeItem: () => {},
});

const load = async () => (await import("./layout.svelte")).layout.sort;

describe("the default agent sort", () => {
  beforeEach(() => {
    stored = {};
    vi.resetModules();
  });

  it("is last activity, newest first, on a fresh install", async () => {
    expect(await load()).toEqual({ by: "updated", desc: true });
  });

  it("stays by hand for someone who ordered agents by hand without choosing a sort", async () => {
    stored["squadron.agent-orders"] = JSON.stringify({ "/p": ["a", "b"] });
    expect(await load()).toEqual({ by: "none", desc: false });
  });

  it("is the sort the user chose", async () => {
    stored["squadron.agent-orders"] = JSON.stringify({ "/p": ["a", "b"] });
    stored["squadron.sort"] = JSON.stringify({ by: "name", desc: false });
    expect(await load()).toEqual({ by: "name", desc: false });
  });
});
