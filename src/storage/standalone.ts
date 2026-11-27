/** Build the single-file HTML for an exported game. Pure, so it can be tested without a browser. */
import { projectToJson, type Project } from '../game/project';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** JSON safe inside <script>: "<" can never start a closing tag; U+2028/U+2029 stay escaped. */
export function scriptSafeJson(p: Project): string {
  return projectToJson(p).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** Code safe inside <script>: no "</script" or "<!--" sequences. */
export function scriptSafeCode(js: string): string {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

export function buildStandaloneHtml(project: Project, playerJs: string): string {
  const title = escapeHtml(project.title || 'Basik game');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Basik Game Engine">
<title>${title}</title>
<style>
html,body{margin:0;height:100%;background:#000;color:#ffff55;font:16px/1.4 Consolas,'Courier New',monospace}
body{display:grid;place-items:center}
main{position:relative}
canvas{display:block;image-rendering:pixelated;outline:none}
#overlay{position:absolute;inset:0;display:grid;place-items:center;white-space:pre-line;text-align:center;background:rgba(0,0,170,.85);padding:16px;cursor:pointer}
#overlay[hidden]{display:none}
footer{position:fixed;bottom:2px;right:8px;font-size:11px;color:#5555ff}
</style>
</head>
<body>
<main>
<canvas id="screen" tabindex="0" aria-label="${title}, game screen"></canvas>
<div id="overlay" role="status"></div>
</main>
<footer>Made with Basik · GW-BASIC lives</footer>
<script type="application/json" id="basik-project">${scriptSafeJson(project)}</script>
<script>${scriptSafeCode(playerJs)}</script>
</body>
</html>
`;
}
