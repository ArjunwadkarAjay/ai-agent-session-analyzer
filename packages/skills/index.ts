// Bundled Skill files (Vite ?raw imports). Installed by the web app into
// <workspace>/.claude/skills. They live at the repo root (skills/<name>/SKILL.md) so `npx skills add` finds them.
import runJob from '../../skills/asa-run-job/SKILL.md?raw';
import judge from '../../skills/asa-session-judge/SKILL.md?raw';
import summarizer from '../../skills/asa-session-summarizer/SKILL.md?raw';
import optimizer from '../../skills/asa-session-optimizer/SKILL.md?raw';
import recommender from '../../skills/asa-skill-recommender/SKILL.md?raw';

export interface BundledSkill {
  name: string;
  title: string;
  content: string;
}

export const BUNDLED_SKILLS: BundledSkill[] = [
  { name: 'asa-run-job', title: 'Job runner (entry point)', content: runJob },
  { name: 'asa-session-judge', title: 'LLM-as-judge evaluator', content: judge },
  { name: 'asa-session-summarizer', title: 'Session summarizer', content: summarizer },
  { name: 'asa-session-optimizer', title: 'Session optimizer', content: optimizer },
  { name: 'asa-skill-recommender', title: 'Skill recommender', content: recommender },
];
