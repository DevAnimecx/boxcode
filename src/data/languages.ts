export type LanguageId =
  | 'c'
  | 'cpp'
  | 'rust'
  | 'go'
  | 'python'
  | 'js'
  | 'ts'
  | 'html'
  | 'java'
  | 'ruby'
  | 'php'
  | 'lua'
  | 'perl'
  | 'bash'
  | 'sql';

export interface LanguageMeta {
  id: LanguageId;
  label: string;
  shortLabel: string;
  extension: string;
  defaultFileName: string;
  isWebPreview?: boolean;
  keywords: string[];
  starterCode: string;
  starterHtml?: string;
  starterCss?: string;
  starterJs?: string;
}

export const LANGUAGES: Record<LanguageId, LanguageMeta> = {
  c: {
    id: 'c',
    label: 'C',
    shortLabel: 'C',
    extension: 'c',
    defaultFileName: 'main.c',
    keywords: [
      'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
      'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'int', 'long', 'register',
      'return', 'short', 'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef',
      'union', 'unsigned', 'void', 'volatile', 'while', 'printf', 'scanf', 'malloc',
      'free', 'strlen', 'strcmp', 'stdio.h', 'stdlib.h', 'string.h', 'math.h', 'NULL',
    ],
    starterCode: `#include <stdio.h>

int main() {
    printf("Hello from Box Code!\\n");
    return 0;
}
`,
  },
  cpp: {
    id: 'cpp',
    label: 'C++',
    shortLabel: 'C++',
    extension: 'cpp',
    defaultFileName: 'main.cpp',
    keywords: [
      'alignas', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
      'constexpr', 'continue', 'default', 'delete', 'do', 'double', 'else', 'enum',
      'false', 'float', 'for', 'if', 'include', 'int', 'iostream', 'long', 'namespace',
      'new', 'nullptr', 'private', 'public', 'return', 'short', 'sizeof', 'static',
      'std', 'string', 'struct', 'switch', 'template', 'this', 'throw', 'true', 'try',
      'typename', 'using', 'vector', 'void', 'while', 'cout', 'cin', 'endl', 'sort',
    ],
    starterCode: `#include <iostream>
#include <vector>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    cout << "Hello, C++17 on Box Code!\\n";
    return 0;
}
`,
  },
  python: {
    id: 'python',
    label: 'Python',
    shortLabel: 'Py',
    extension: 'py',
    defaultFileName: 'main.py',
    keywords: [
      'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
      'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for',
      'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or',
      'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'print', 'input',
      'len', 'range', 'enumerate', 'zip', 'map', 'filter', 'list', 'dict', 'set', 'int', 'str',
    ],
    starterCode: `def greet(name: str) -> str:
    return f"Hello, {name}!"

print(greet("Box Code"))
for i in range(1, 4):
    print(f"Step {i}")
`,
  },
  js: {
    id: 'js',
    label: 'JavaScript',
    shortLabel: 'JS',
    extension: 'js',
    defaultFileName: 'main.js',
    keywords: [
      'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
      'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally',
      'for', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null',
      'return', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined',
      'var', 'void', 'while', 'console', 'log', 'Array', 'Object', 'Math', 'JSON', 'Promise',
    ],
    starterCode: `const nums = [1, 2, 3, 4, 5];
const squares = nums.map((n) => n * n);

console.log("Box Code JS:", squares);
`,
  },
  html: {
    id: 'html',
    label: 'HTML / CSS / JS',
    shortLabel: 'Web',
    extension: 'html',
    defaultFileName: 'index.html',
    isWebPreview: true,
    keywords: [
      'div', 'span', 'section', 'main', 'header', 'footer', 'button', 'input', 'form',
      'h1', 'h2', 'p', 'ul', 'li', 'a', 'img', 'style', 'script', 'class', 'id',
      'display', 'flex', 'grid', 'color', 'background', 'padding', 'margin', 'border-radius',
      'document', 'querySelector', 'addEventListener', 'textContent',
    ],
    starterCode: '',
    starterHtml: `<div class="card">
  <h1>Box Code Live</h1>
  <p>Edit HTML, CSS, or JS — updates automatically.</p>
  <button id="btn">Tap count: 0</button>
</div>`,
    starterCss: `body {
  font-family: system-ui, sans-serif;
  background: #0f0f14;
  color: #f5f5f5;
  display: grid;
  place-items: center;
  min-height: 90vh;
  margin: 0;
}

.card {
  background: #1a1a24;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 12px;
  padding: 24px;
  text-align: center;
  max-width: 320px;
}

button {
  background: #4f46e5;
  color: white;
  border: none;
  border-radius: 8px;
  padding: 10px 18px;
  font-weight: 600;
  cursor: pointer;
}`,
    starterJs: `let count = 0;
const btn = document.getElementById('btn');
btn?.addEventListener('click', () => {
  count += 1;
  btn.textContent = \`Tap count: \${count}\`;
});`,
  },
  java: {
    id: 'java',
    label: 'Java',
    shortLabel: 'Java',
    extension: 'java',
    defaultFileName: 'Main.java',
    keywords: [
      'abstract', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
      'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
      'finally', 'float', 'for', 'if', 'implements', 'import', 'instanceof', 'int',
      'interface', 'long', 'new', 'null', 'package', 'private', 'protected', 'public',
      'return', 'short', 'static', 'String', 'super', 'switch', 'this', 'throw',
      'throws', 'try', 'void', 'while', 'System', 'out', 'println', 'Scanner',
    ],
    starterCode: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello from Java on Box Code!");
    }
}
`,
  },
  ts: {
    id: 'ts',
    label: 'TypeScript',
    shortLabel: 'TS',
    extension: 'ts',
    defaultFileName: 'main.ts',
    keywords: [
      'interface', 'type', 'enum', 'implements', 'readonly', 'private', 'public',
      'protected', 'abstract', 'as', 'const', 'let', 'function', 'return', 'async',
      'await', 'number', 'string', 'boolean', 'unknown', 'never', 'void', 'Array',
      'Record', 'Promise', 'console', 'log',
    ],
    starterCode: `interface User {
  name: string;
  score: number;
}

const team: User[] = [
  { name: "Aarav", score: 92 },
  { name: "Priya", score: 96 },
];

const total = team.reduce((acc, u) => acc + u.score, 0);
console.log("Average:", total / team.length);
`,
  },
  bash: {
    id: 'bash',
    label: 'Bash / Shell',
    shortLabel: 'Bash',
    extension: 'sh',
    defaultFileName: 'main.sh',
    keywords: [
      'echo', 'printf', 'if', 'then', 'elif', 'else', 'fi', 'for', 'in', 'do', 'done',
      'while', 'case', 'esac', 'function', 'local', 'export', 'read', 'exit', 'grep',
      'awk', 'sed', 'sort', 'uniq', 'wc', 'cat',
    ],
    starterCode: `name="Box Code"
total=0

for i in 1 2 3 4 5; do
  total=$((total + i))
  echo "Step $i: total=$total"
done

echo "Done with $name!"
`,
  },
  sql: {
    id: 'sql',
    label: 'SQL (SQLite)',
    shortLabel: 'SQL',
    extension: 'sql',
    defaultFileName: 'query.sql',
    keywords: [
      'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
      'CREATE', 'TABLE', 'PRIMARY', 'KEY', 'INTEGER', 'TEXT', 'REAL', 'JOIN', 'INNER',
      'LEFT', 'ON', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'LIMIT', 'COUNT',
      'SUM', 'AVG', 'MIN', 'MAX', 'DISTINCT', 'AS', 'AND', 'OR', 'NOT', 'NULL',
    ],
    starterCode: `CREATE TABLE students (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  score INTEGER NOT NULL
);

INSERT INTO students (name, score) VALUES
  ('Aarav', 94),
  ('Priya', 98),
  ('Rohan', 86);

SELECT name, score
FROM students
WHERE score >= 90
ORDER BY score DESC;
`,
  },
  rust: {
    id: 'rust',
    label: 'Rust',
    shortLabel: 'Rust',
    extension: 'rs',
    defaultFileName: 'main.rs',
    keywords: [
      'fn', 'let', 'mut', 'const', 'pub', 'struct', 'enum', 'impl', 'trait', 'for',
      'in', 'while', 'loop', 'if', 'else', 'match', 'return', 'use', 'mod', 'crate',
      'Vec', 'String', 'Option', 'Result', 'Some', 'None', 'Ok', 'Err', 'println!',
      'format!', 'vec!', 'iter', 'collect', 'map', 'filter', 'unwrap',
    ],
    starterCode: `fn main() {
    let nums = vec![1, 3, 2, 8, 5];
    let total: i32 = nums.iter().sum();
    println!("Rust on Box Code! Sum = {}", total);
}
`,
  },
  go: {
    id: 'go',
    label: 'Go (Golang)',
    shortLabel: 'Go',
    extension: 'go',
    defaultFileName: 'main.go',
    keywords: [
      'package', 'import', 'func', 'var', 'const', 'type', 'struct', 'interface',
      'map', 'chan', 'go', 'defer', 'select', 'case', 'default', 'for', 'range',
      'if', 'else', 'switch', 'return', 'break', 'continue', 'make', 'len', 'append',
      'cap', 'fmt', 'Println', 'Printf', 'Sprintf', 'strings', 'sort', 'nil', 'err',
    ],
    starterCode: `package main

import "fmt"

func main() {
	nums := []int{1, 3, 2, 8, 5}
	sum := 0
	for _, n := range nums {
		sum += n
	}
	fmt.Printf("Go on Box Code! Sum = %d\\n", sum)
}
`,
  },
  ruby: {
    id: 'ruby',
    label: 'Ruby',
    shortLabel: 'Ruby',
    extension: 'rb',
    defaultFileName: 'main.rb',
    keywords: [
      'def', 'end', 'class', 'module', 'if', 'elsif', 'else', 'unless', 'while',
      'until', 'for', 'in', 'do', 'begin', 'rescue', 'ensure', 'return', 'yield',
      'puts', 'print', 'p', 'each', 'map', 'select', 'reduce', 'sum', 'nil', 'true', 'false',
    ],
    starterCode: `nums = [1, 3, 2, 8, 5]
puts "Ruby on Box Code! Sum = #{nums.sum}"
`,
  },
  php: {
    id: 'php',
    label: 'PHP',
    shortLabel: 'PHP',
    extension: 'php',
    defaultFileName: 'main.php',
    keywords: [
      'function', 'return', 'if', 'elseif', 'else', 'for', 'foreach', 'as', 'while',
      'switch', 'case', 'class', 'public', 'private', 'protected', 'new', 'echo',
      'print_r', 'array', 'count', 'array_sum', 'array_map', 'implode', 'explode', 'strlen',
    ],
    starterCode: `<?php
$nums = [1, 3, 2, 8, 5];
echo "PHP on Box Code! Sum = " . array_sum($nums) . "\\n";
`,
  },
  lua: {
    id: 'lua',
    label: 'Lua',
    shortLabel: 'Lua',
    extension: 'lua',
    defaultFileName: 'main.lua',
    keywords: [
      'local', 'function', 'end', 'if', 'then', 'elseif', 'else', 'for', 'in',
      'while', 'repeat', 'until', 'do', 'return', 'break', 'and', 'or', 'not',
      'true', 'false', 'nil', 'print', 'pairs', 'ipairs', 'table', 'string', 'math',
    ],
    starterCode: `local nums = {1, 3, 2, 8, 5}
local sum = 0
for _, v in ipairs(nums) do
  sum = sum + v
end
print("Lua on Box Code! Sum = " .. sum)
`,
  },
  perl: {
    id: 'perl',
    label: 'Perl',
    shortLabel: 'Perl',
    extension: 'pl',
    defaultFileName: 'main.pl',
    keywords: [
      'use', 'strict', 'warnings', 'my', 'sub', 'return', 'if', 'elsif', 'else',
      'unless', 'for', 'foreach', 'while', 'print', 'say', 'chomp', 'split', 'join',
      'push', 'pop', 'shift', 'keys', 'values', 'sort', 'length',
    ],
    starterCode: `use strict;
use warnings;
my @nums = (1, 3, 2, 8, 5);
my $sum = 0;
$sum += $_ for @nums;
print "Perl on Box Code! Sum = $sum\\n";
`,
  },
};

export const LANGUAGE_LIST: LanguageMeta[] = [
  LANGUAGES.c,
  LANGUAGES.cpp,
  LANGUAGES.rust,
  LANGUAGES.go,
  LANGUAGES.python,
  LANGUAGES.js,
  LANGUAGES.ts,
  LANGUAGES.java,
  LANGUAGES.html,
  LANGUAGES.ruby,
  LANGUAGES.php,
  LANGUAGES.lua,
  LANGUAGES.perl,
  LANGUAGES.bash,
  LANGUAGES.sql,
];
