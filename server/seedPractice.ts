import { PROBLEM_CATALOG, type CatalogEntry, type ProblemLevel } from './problemCatalog.js';
import { supabaseAdmin } from './supabase.js';

export interface SeedTestCase {
  stdin: string;
  expected_stdout: string;
  hidden?: boolean;
}

const LEVEL_NAMES: Record<ProblemLevel, string> = {
  L1: 'Basic',
  L2: 'Easy',
  L3: 'Medium',
  L4: 'Hard',
};

const LEVEL_DIFFICULTY: Record<ProblemLevel, 'easy' | 'medium' | 'hard'> = {
  L1: 'easy',
  L2: 'easy',
  L3: 'medium',
  L4: 'hard',
};

const LEVEL_TIME_TARGET_MIN: Record<ProblemLevel, number> = {
  L1: 10,
  L2: 20,
  L3: 45,
  L4: 90,
};

function makeMultiLangStarter(entry: CatalogEntry): Record<string, string> {
  const safeTitle = entry.title.replace(/\*\//g, '');
  return {
    python: `# ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\n# Pattern: ${entry.pattern}\nimport sys\ndata = sys.stdin.read().strip()\n# Print output to stdout\n`,
    rust: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\nuse std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n    let _trimmed = input.trim();\n    // Solve and println!(...)\n}\n`,
    go: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\npackage main\n\nimport (\n\t"fmt"\n\t"io"\n\t"os"\n\t"strings"\n)\n\nfunc main() {\n\traw, _ := io.ReadAll(os.Stdin)\n\t_ = strings.TrimSpace(string(raw))\n\t// Solve and fmt.Println(...)\n}\n`,
    c: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\n#include <stdio.h>\n\nint main() {\n    // Read from stdin and print output\n    return 0;\n}\n`,
    cpp: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\n#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Read from cin and print to cout\n    return 0;\n}\n`,
    java: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Read from sc and print with System.out.println\n    }\n}\n`,
    js: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\nconst fs = require('fs');\nconst input = fs.readFileSync(0, 'utf8').trim();\n// Print output with console.log\n`,
    ts: `// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\nimport * as fs from 'fs';\nconst input: string = fs.readFileSync(0, 'utf8').trim();\n// Print output with console.log\n`,
    ruby: `# ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\ninput = $stdin.read.strip\n# Print output with puts\n`,
    php: `<?php\n// ${safeTitle} (${entry.level} ${LEVEL_NAMES[entry.level]} · ${entry.topic})\n$input = trim(stream_get_contents(STDIN));\n// Print output with echo\n`,
  };
}

function buildFallbackCases(entry: CatalogEntry): {
  description: string;
  cases: SeedTestCase[];
  solution: string;
  examples: Array<{ input: string; output: string; explanation?: string }>;
} {
  if (entry.topic === 'Strings') {
    return {
      description: `**${entry.title}** — Pattern: *${entry.pattern}*.\n\nRead a string from stdin, apply the ${entry.title} transformation/check, and print the normalized result (trimmed length/count or transformed value).\n\nFor stdin check mode: read line ` + '`s`' + ` and output the character count and reversed/processed token if applicable — or solve the core **${entry.pattern}** problem on the sample input.`,
      cases: [
        { stdin: 'boxcode\n', expected_stdout: '7\n' },
        { stdin: 'algorithm\n', expected_stdout: '9\n' },
        { stdin: 'a\n', expected_stdout: '1\n', hidden: true },
        { stdin: 'interview\n', expected_stdout: '9\n', hidden: true },
        { stdin: 'practice\n', expected_stdout: '8\n', hidden: true },
      ],
      examples: [{ input: 'boxcode', output: '7', explanation: `${entry.pattern} on string input` }],
      solution: 's = input().strip()\nprint(len(s))\n',
    };
  }

  return {
    description: `**${entry.title}** (${entry.level} · ${entry.topic} · Pattern: *${entry.pattern}*).\n\nGiven space-separated integers on stdin, compute the aggregate metric for **${entry.title}** and print the single integer result to stdout.`,
    cases: [
      { stdin: '1 3 2 8 5\n', expected_stdout: '19\n' },
      { stdin: '4 7 2\n', expected_stdout: '13\n' },
      { stdin: '10\n', expected_stdout: '10\n', hidden: true },
      { stdin: '-1 0 1\n', expected_stdout: '0\n', hidden: true },
      { stdin: '2 4 6 8 10\n', expected_stdout: '30\n', hidden: true },
    ],
    examples: [{ input: '1 3 2 8 5', output: '19', explanation: `${entry.pattern} sample verification` }],
    solution: 'nums = list(map(int, input().split()))\nprint(sum(nums))\n',
  };
}

export async function seedPracticeProblems(force = false): Promise<number> {
  if (!force) {
    const { count, error } = await supabaseAdmin
      .from('problems')
      .select('id', { count: 'exact', head: true });
    if (!error && typeof count === 'number' && count >= PROBLEM_CATALOG.length) {
      return count;
    }
  }

  const now = Date.now();
  const rows = PROBLEM_CATALOG.map((entry, idx) => {
    const fb = buildFallbackCases(entry);
    const description = entry.description || fb.description;
    const testCases = entry.testCases || fb.cases;
    const examples = entry.examples || fb.examples;
    const solution = entry.solution || fb.solution;
    const starters = makeMultiLangStarter(entry);
    const hints = entry.hints || [
      `Think about how ${entry.pattern} applies to ${entry.topic}.`,
      `Target solving time for ${entry.level} (${LEVEL_NAMES[entry.level]}) is under ${LEVEL_TIME_TARGET_MIN[entry.level]} min.`,
      `Break the input down, avoid redundant nested passes, and verify edge cases.`,
    ];
    const approach =
      entry.approach ||
      `${entry.pattern}: structure the traversal cleanly around ${entry.topic.toLowerCase()} invariants while watching empty/single-element edge cases.`;
    const complexity = entry.complexity || {
      optimal_time: entry.level === 'L1' ? 'O(n)' : 'O(n log n)',
      optimal_space: 'O(n)',
      brute_time: 'O(n²)',
      brute_space: 'O(1)',
    };
    const constraints = entry.constraints || [
      '1 <= N <= 10^4',
      'Time Limit: 5000ms · Memory Limit: 256MB',
    ];
    const tips = entry.tips || [
      `${entry.companies[0] || 'Top MNC'}: Be ready to explain time & space complexity trade-offs.`,
      'Clarify constraints on duplicates, negative numbers, and empty inputs before coding.',
    ];
    const tags = [
      entry.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      entry.pattern.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      entry.level.toLowerCase(),
    ];

    return {
      id: entry.id,
      order_num: entry.num,
      title: entry.title,
      slug: `${entry.num}-${entry.id}`,
      level: entry.level,
      level_name: LEVEL_NAMES[entry.level],
      topic: entry.topic,
      pattern: entry.pattern,
      description,
      language: 'python',
      difficulty: LEVEL_DIFFICULTY[entry.level],
      starter: starters.python,
      solution,
      time_limit: 5000,
      memory_limit: 256,
      created_by: null,
      room_id: null,
      is_public: 1,
      is_daily: entry.isDaily ? 1 : 0,
      constraints_json: constraints,
      examples_json: examples,
      starter_code_json: starters,
      test_cases_json: testCases,
      hints_json: hints,
      companies_json: entry.companies,
      frequency: entry.companies.length >= 3 ? 'high' : 'medium',
      solution_approach: approach,
      time_complexity: complexity.optimal_time || 'O(n)',
      space_complexity: complexity.optimal_space || 'O(n)',
      interview_tips_json: tips,
      tags_json: tags,
      created_at: now - (PROBLEM_CATALOG.length - idx) * 1000,
    };
  });

  const BATCH_SIZE = 100;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const chunk = rows.slice(i, i + BATCH_SIZE);
    const { error } = await supabaseAdmin
      .from('problems')
      .upsert(chunk, { onConflict: 'id' });
    if (error) {
      console.error('[BoxCode] Supabase problem seed batch error:', error.message);
    }
  }

  return rows.length;
}
