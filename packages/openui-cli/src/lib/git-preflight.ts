export function gitInstallHint(platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") {
    return "Install it with `winget install --id Git.Git -e --source winget` or `choco install git`, or download it from https://git-scm.com/download/win. Then open a new terminal and rerun this command.";
  }
  if (platform === "darwin") {
    return "Install it with `brew install git` or `xcode-select --install`, then rerun this command.";
  }
  return "Install it with your package manager, e.g. `sudo apt install git` (Debian/Ubuntu) or `sudo dnf install git` (Fedora), then rerun this command.";
}

export function gitMissingMessage(platform?: NodeJS.Platform): string {
  return `git is required to download from GitHub but was not found in PATH.\n${gitInstallHint(platform)}`;
}
