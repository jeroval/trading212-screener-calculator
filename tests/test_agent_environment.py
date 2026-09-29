"""Structural checks for the repository's Codex agent setup."""

import json
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]


class AgentEnvironmentTests(unittest.TestCase):
    def test_continuity_files_exist_and_are_referenced(self):
        agents_path = ROOT / "AGENTS.md"
        system_path = ROOT / "AGENT_SYSTEM.md"
        reference_dir = ROOT / "docs" / "agent" / "reference"
        module_paths = {
            "BOOTSTRAP.md": reference_dir / "BOOTSTRAP.md",
            "ENGINEERING.md": reference_dir / "ENGINEERING.md",
            "LEARNING.md": reference_dir / "LEARNING.md",
        }
        project_path = ROOT / "docs" / "agent" / "PROJECT.md"
        memory_path = ROOT / "docs" / "amelioration-continue.md"

        self.assertTrue(agents_path.is_file())
        self.assertTrue(system_path.is_file())
        for module_path in module_paths.values():
            self.assertTrue(module_path.is_file(), f"Missing governed module: {module_path}")
        self.assertTrue(project_path.is_file())
        self.assertTrue(memory_path.is_file())

        agents = agents_path.read_text(encoding="utf-8")
        system = system_path.read_text(encoding="utf-8")
        improvement_skill = (
            ROOT / ".agents" / "skills" / "amelioration-continue" / "SKILL.md"
        ).read_text(encoding="utf-8")
        self.assertIn("AGENT_SYSTEM.md", agents)
        self.assertIn("docs/agent/PROJECT.md", system)
        self.assertIn("docs/amelioration-continue.md", improvement_skill)
        for module_name in module_paths:
            self.assertIn(module_name, agents)
            self.assertIn(module_name, system)

    def test_governed_agent_files_share_one_version_and_valid_links(self):
        governed_paths = [
            ROOT / "AGENTS.md",
            ROOT / "AGENT_SYSTEM.md",
            ROOT / "docs" / "agent" / "reference" / "BOOTSTRAP.md",
            ROOT / "docs" / "agent" / "reference" / "ENGINEERING.md",
            ROOT / "docs" / "agent" / "reference" / "LEARNING.md",
        ]
        version_pattern = re.compile(r"^Version du socle : \*\*(\d+\.\d+\.\d+)\*\*", re.M)
        versions = set()

        for path in governed_paths:
            content = path.read_text(encoding="utf-8")
            match = version_pattern.search(content)
            self.assertIsNotNone(match, f"Missing governed version: {path}")
            versions.add(match.group(1))

            for target in re.findall(r"\[[^\]]+\]\(([^)]+)\)", content):
                local_target = target.split("#", 1)[0]
                if not local_target or "://" in local_target:
                    continue
                resolved = (path.parent / local_target).resolve()
                self.assertTrue(resolved.is_file(), f"Broken local link in {path}: {target}")

        self.assertEqual(
            len(versions),
            1,
            f"Governed agent files have mismatched versions: {versions}",
        )

    def test_each_skill_has_valid_unique_metadata(self):
        skill_files = sorted((ROOT / ".agents" / "skills").glob("*/SKILL.md"))
        self.assertTrue(skill_files, "No repository skills were found")

        names = []
        for skill_file in skill_files:
            content = skill_file.read_text(encoding="utf-8")
            match = re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|\Z)", content, re.S)
            self.assertIsNotNone(match, f"Missing YAML front matter: {skill_file}")
            metadata = match.group(1)
            name_match = re.search(r"^name:\s*(\S.*?)\s*$", metadata, re.M)
            description_match = re.search(r"^description:\s*(\S.*?)\s*$", metadata, re.M)

            self.assertIsNotNone(name_match, f"Missing skill name: {skill_file}")
            self.assertIsNotNone(description_match, f"Missing skill description: {skill_file}")
            name = name_match.group(1)
            self.assertEqual(skill_file.parent.name, name)
            names.append(name)

        self.assertEqual(len(names), len(set(names)), "Skill names must be unique")

    def test_vscode_tasks_reuse_validation_and_launch_commands(self):
        tasks_path = ROOT / ".vscode" / "tasks.json"
        launch_path = ROOT / ".vscode" / "launch.json"
        self.assertTrue(tasks_path.is_file())
        self.assertTrue(launch_path.is_file())

        tasks = json.loads(tasks_path.read_text(encoding="utf-8"))
        launch = json.loads(launch_path.read_text(encoding="utf-8"))
        by_label = {task["label"]: task for task in tasks["tasks"]}

        validate = by_label["Portfolio Studio: vérifier la qualité"]
        self.assertIn("tools/verify.py", validate["args"])
        self.assertEqual(validate["command"], "python3")
        self.assertEqual(validate["windows"]["command"], "py")
        self.assertIn("tools/verify.py", validate["windows"]["args"])

        for configuration in launch["configurations"]:
            prelaunch = configuration.get("preLaunchTask")
            if prelaunch:
                self.assertIn(prelaunch, by_label)


if __name__ == "__main__":
    unittest.main()
