<p align="center">
  <img src="src-tauri/icons/icon.png" alt="Squadron logo" width="128" height="128">
</p>

<h1 align="center">Squadron</h1>

<p align="center"><strong>Drive a whole squadron of Claude Code agents without losing track of any.</strong></p>

<p align="center">Squadron is a desktop app that makes piloting several agents at once simple: start them across all your projects, see at a glance which one is working, waiting for you or done, answer their permission requests in one click, and review their diffs before anything ships.</p>

<p align="center">And it is yours to shape: extensions plug in your tools, such as GitHub, Bitbucket, GitLab, Jira or Asana, add panels and tools for your agents, and you can write your own.</p>

<p align="center">
  <a href="https://akki-team.github.io/squadron/"><img src="docs/website-button.svg" alt="Visit the website" width="200" height="44"></a>
</p>

## Install

Install [Claude Code](https://docs.claude.com/en/docs/claude-code/setup) and log in once in a terminal with `claude auth login`. Then, on Linux or macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/akki-team/squadron/main/install.sh | bash
```

**Linux.** It puts the AppImage in `~/.local/bin` and adds Squadron to your applications. AppImages need FUSE (`libfuse2`): on Ubuntu and Debian the script installs it when missing, and asks for your password then. Installed Squadron from the `.deb` before? Run the script again: it switches you to the AppImage and removes the package, so updates stop asking for your password.

**macOS.** It puts Squadron in `/Applications`, for Apple Silicon and Intel Macs. You can also download the `.dmg` from the [latest release](https://github.com/akki-team/squadron/releases/latest): Squadron is not notarized by Apple, so on first launch macOS refuses to open it; open **System Settings › Privacy & Security** and click **Open Anyway**, once.

Squadron checks for updates every ten minutes, and on demand from its menu with **Check for updates**: when one is out, the status bar shows **Update**, and one click downloads it, installs it and restarts, without a password. Only the `.deb` asks for one at each update.

## Pull requests

To follow pull requests, Squadron needs the extension of each project's forge. **Settings › Pull requests** offers the GitHub, Bitbucket, GitLab or Azure DevOps extension for a project on github.com, bitbucket.org, gitlab.com or dev.azure.com; install it, then add an account to it: a personal access token for GitHub, your Atlassian email and an API token for Bitbucket, the address of your GitLab and a personal access token for GitLab, your organization and a personal access token for Azure DevOps.

## Develop

```bash
pnpm install
pnpm app
```

The dev build keeps its own data (`dev.squadron.desktop.dev`) and keyring entry, apart from the installed Squadron, so both can run side by side. Its first start copies the projects, settings and layout of the installed one; agents and tokens are not copied.

`pnpm check` runs the type checks, the tests, rustfmt and clippy.

## Release

Every change reaches `main` through a pull request, which can only be merged once its `test` and `secrets` checks pass. `scripts/release.sh <version> [notes] [fr=notes]` opens the pull request "Squadron <version>" with the new version and changelog. Once it is merged, `scripts/release.sh tag <version>` pushes the `v<version>` tag: GitHub Actions tests again, then builds the Linux packages (`.deb`, AppImage), the macOS ones (`.dmg`, universal app) and the Windows installer with their update signatures, and the apps already installed pick the release up within ten minutes. The signing key lives in the repository secret `TAURI_SIGNING_PRIVATE_KEY`. A release with a new feature bumps the minor version; one made of fixes only bumps the patch.
