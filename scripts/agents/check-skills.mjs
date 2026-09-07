import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";

const projectSkillsRoot = "agent-skills";
const codexRoot = ".agents/skills";
const claudeRoot = ".claude/skills";

async function listDirectories(path) {
  const entries = await readdir(path, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
}

async function listFiles(path, root = path) {
  const entries = await readdir(path, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(path, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(fullPath, root)));
    } else if (entry.isFile()) {
      files.push(relative(root, fullPath));
    }
  }
  return files.sort();
}

async function assertMirror(source, destination, label) {
  const sourceFiles = await listFiles(source);
  const destinationFiles = await listFiles(destination);
  if (JSON.stringify(sourceFiles) !== JSON.stringify(destinationFiles)) {
    throw new Error(`${label}: file lists differ`);
  }

  for (const file of sourceFiles) {
    const [sourceContent, destinationContent] = await Promise.all([
      readFile(join(source, file)),
      readFile(join(destination, file)),
    ]);
    if (!sourceContent.equals(destinationContent)) {
      throw new Error(`${label}: ${file} differs`);
    }
  }
}

for (const skill of await listDirectories(projectSkillsRoot)) {
  const source = join(projectSkillsRoot, skill);
  await assertMirror(source, join(codexRoot, skill), `Codex ${skill}`);
  await assertMirror(source, join(claudeRoot, skill), `Claude ${skill}`);
}

await assertMirror(
  join(codexRoot, "react-router"),
  join(claudeRoot, "react-router"),
  "Claude React Router",
);

console.log("Agent skill mirrors are in sync.");
