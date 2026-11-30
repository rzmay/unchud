const releaseRepository = "https://github.com/rzmay/unchud";
const status = document.querySelector("#release-status");
const downloadLinks = document.querySelectorAll("a[data-file]");

async function showRelease() {
  try {
    const response = await fetch(
      "https://api.github.com/repos/rzmay/unchud/releases/latest",
      { signal: AbortSignal.timeout(5000) },
    );
    if (response.status === 404) {
      status.textContent =
        "Installers will appear here once the first release is published.";
      return;
    }
    if (!response.ok) return;
    const release = await response.json();
    if (
      typeof release.tag_name !== "string" ||
      !/^v\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(release.tag_name) ||
      !Array.isArray(release.assets)
    )
      return;
    const uploaded = new Set(
      release.assets
        .filter((asset) => asset?.state === "uploaded")
        .map((asset) => asset.name),
    );
    const tag = encodeURIComponent(release.tag_name);
    for (const link of downloadLinks) {
      if (!uploaded.has(link.dataset.file)) continue;
      link.href =
        releaseRepository +
        "/releases/download/" +
        tag +
        "/" +
        encodeURIComponent(link.dataset.file);
      link.textContent = "Download for " + link.dataset.platform;
    }
    status.textContent = "Latest release " + release.tag_name;
  } catch {
    // The repository release links remain available when GitHub's API cannot be reached.
  }
}

void showRelease();
