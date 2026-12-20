// Blueprint router bridge & GitHub Lean source linker for kejace/vbkp-lagrangian-multiforms.
const SLUG = "proof";
const REPO_URL = "https://github.com/kejace/vbkp-lagrangian-multiforms";
const projects = new Map();
let declMap = null;
let declPromise = null;
let scheduled = false;
let pendingScroll = null;

async function loadProject(kind) {
  if (!projects.has(kind)) {
    projects.set(
      kind,
      fetch(`./${kind}/project.json`).then((r) => {
        if (!r.ok) throw new Error(`Cannot read blueprint project.json (${r.status})`);
        return r.json();
      })
    );
  }
  return projects.get(kind);
}

async function ensureDeclMap() {
  if (declMap) return declMap;
  if (!declPromise) {
    declPromise = loadProject(SLUG)
      .then((proj) => {
        const map = new Map();
        for (const entry of proj.entries || []) {
          for (const item of entry.lean || []) {
            if (item && item.name && item.file) {
              map.set(item.name, {
                file: item.file,
                line: item.line || null,
                url:
                  item.url ||
                  `${REPO_URL}/blob/main/${item.file}${item.line ? `#L${item.line}` : ""}`,
              });
            }
          }
        }
        declMap = map;
        return map;
      })
      .catch(() => new Map());
  }
  return declPromise;
}

async function resolveLocation() {
  const prefix = `#/${SLUG}#`;
  if (!location.hash.startsWith(prefix)) return;
  const raw = location.hash.slice(prefix.length);
  const label = decodeURIComponent(raw);
  const project = await loadProject(SLUG);
  const ref = project.refs && project.refs[label];
  if (!ref || location.hash !== `${prefix}${raw}`) return;
  const destination = ref.id || `ch-${ref.ch + 1}`;
  pendingScroll = ref.anchor || null;
  history.replaceState(null, "", `#/${SLUG}#${destination}`);
  window.dispatchEvent(new Event("hashchange"));
}

function linkLeanHeads(map) {
  if (!map || !map.size) return;
  for (const head of document.querySelectorAll(".lean-head:not([data-gh-linked])")) {
    const codeEl = head.querySelector("code");
    if (!codeEl) continue;
    const declName = (codeEl.textContent || "").trim();
    const info = map.get(declName);
    head.dataset.ghLinked = "1";
    if (!info) continue;
    const link = document.createElement("a");
    link.className = "lean-gh-link";
    link.href = info.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.title = `Open ${info.file}${info.line ? `:${info.line}` : ""} on GitHub`;
    link.textContent = info.line ? `${info.file}:${info.line} ↗` : `${info.file} ↗`;
    head.appendChild(link);
  }
}

function rewriteProjectHome() {
  for (const a of document.querySelectorAll("a.project-home:not([data-paper-home])")) {
    a.dataset.paperHome = "1";
    a.href = "../";
    a.title = "Back to paper overview";
    a.textContent = "← Paper overview";
  }
}

function annotate() {
  scheduled = false;
  rewriteProjectHome();
  if (declMap) {
    linkLeanHeads(declMap);
  } else {
    ensureDeclMap().then((m) => linkLeanHeads(m));
  }
  if (pendingScroll) {
    const target = document.getElementById(pendingScroll);
    if (target) {
      target.scrollIntoView({ block: "center" });
      pendingScroll = null;
    }
  }
  const doc = document.querySelector(".doc-main .doc");
  if (!doc || !location.hash.startsWith(`#/${SLUG}`) || doc.querySelector(":scope > .reader-scope")) return;
  const aside = document.createElement("aside");
  aside.className = "reader-scope";
  aside.innerHTML = `<a href="../">Paper page</a> · <a href="https://hexagonmath.org/2612.04872" target="_blank" rel="noopener">HexagonMath</a> · <a href="https://palomar-registry.org/entry?id=PALOMAR-2026-12-19-000309&version=1" target="_blank" rel="noopener">Palomar Registry</a> · <a href="${REPO_URL}" target="_blank" rel="noopener">Lean 4 source</a><p>Interactive dependency blueprint mapping every definition, lemma, proposition, theorem, and corollary to its kernel-checked Lean&nbsp;4.36 declaration (click any <b>L∃∀N</b> tag to inspect source code and jump to GitHub, or click <b>Open in graph</b> for the interactive dependency DAG).</p>`;
  doc.prepend(aside);
}

new MutationObserver(() => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(annotate);
  }
}).observe(document.body, { childList: true, subtree: true });
window.addEventListener("hashchange", () => {
  resolveLocation();
  requestAnimationFrame(annotate);
});
resolveLocation();
annotate();
