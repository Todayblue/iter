import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

const projectSkillsRoot = "agent-skills";
const codexRoot = ".agents/skills";
const claudeRoot = ".claude/skills";

async function listDirectories(path) {
  const entries = await readdir(path, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

async function replaceDirectory(source, destination) {
  await rm(destination, { recursive: true, force: true });
  await mkdir(dirname(destination), { recursive: true });
  await cp(source, destination, { recursive: true });
}

await mkdir(codexRoot, { recursive: true });
await mkdir(claudeRoot, { recursive: true });

for (const skill of await listDirectories(projectSkillsRoot)) {
  const source = join(projectSkillsRoot, skill);
  await replaceDirectory(source, join(codexRoot, skill));
  await replaceDirectory(source, join(claudeRoot, skill));
}

await replaceDirectory(join(codexRoot, "react-router"), join(claudeRoot, "react-router"));

console.log("Agent skills synchronized.");
