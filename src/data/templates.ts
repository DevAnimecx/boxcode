import type { LanguageId } from './languages';

export interface StarterTemplate {
  id: string;
  title: string;
  description: string;
  language: LanguageId;
  code: string;
  htmlCode?: string;
  cssCode?: string;
  jsCode?: string;
  stdin?: string;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'empty-c',
    title: 'Empty C with main()',
    description: 'Clean C11 boilerplate ready for scanf/printf.',
    language: 'c',
    code: `#include <stdio.h>

int main() {
    printf("Hello, World!\\n");
    return 0;
}
`,
  },
  {
    id: 'c-stdin',
    title: 'C with STDIN Sum',
    description: 'Reads two integers from STDIN and prints their sum.',
    language: 'c',
    stdin: '14 28',
    code: `#include <stdio.h>

int main() {
    int a, b;
    if (scanf("%d %d", &a, &b) == 2) {
        printf("Sum = %d\\n", a + b);
    } else {
        printf("Provide two numbers in STDIN.\\n");
    }
    return 0;
}
`,
  },
  {
    id: 'cpp-dsa',
    title: 'C++ DSA Starter',
    description: 'Fast I/O, vector, and algorithm header included.',
    language: 'cpp',
    stdin: '5\n4 1 9 2 7',
    code: `#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    if (!(cin >> n)) return 0;
    vector<int> arr(n);
    for (int &x : arr) cin >> x;
    sort(arr.begin(), arr.end());
    for (int x : arr) cout << x << " ";
    cout << "\\n";
    return 0;
}
`,
  },
  {
    id: 'python-script',
    title: 'Python Script',
    description: 'Minimal Python 3 starter with a helper function.',
    language: 'python',
    code: `def factorial(n: int) -> int:
    res = 1
    for i in range(2, n + 1):
        res *= i
    return res

for k in range(1, 7):
    print(f"{k}! = {factorial(k)}")
`,
  },
  {
    id: 'js-node',
    title: 'JavaScript Runner',
    description: 'Clean Node.js script for arrays, objects, and logic.',
    language: 'js',
    code: `const scores = [88, 92, 79, 95, 84];
const avg = scores.reduce((a, b) => a + b, 0) / scores.length;

console.log("Scores:", scores.join(", "));
console.log("Average:", avg.toFixed(1));
`,
  },
  {
    id: 'html-css-js',
    title: 'HTML + CSS + JS',
    description: 'Interactive split-pane web card with live re-render.',
    language: 'html',
    code: '',
    htmlCode: `<main class="box">
  <h1>Quick Timer</h1>
  <p id="display">0.0s</p>
  <div class="row">
    <button id="toggle">Start</button>
    <button id="reset" class="ghost">Reset</button>
  </div>
</main>`,
    cssCode: `body {
  font-family: system-ui, sans-serif;
  background: #0f0f14;
  color: #f5f5f5;
  display: grid;
  place-items: center;
  min-height: 90vh;
  margin: 0;
}
.box {
  background: #1a1a24;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 12px;
  padding: 24px 28px;
  text-align: center;
}
#display {
  font-size: 2rem;
  font-weight: 700;
  margin: 12px 0 20px;
  color: #34d399;
}
.row { display: flex; gap: 8px; justify-content: center; }
button {
  background: #4f46e5;
  color: #fff;
  border: 0;
  border-radius: 8px;
  padding: 9px 16px;
  font-weight: 600;
  cursor: pointer;
}
button.ghost { background: rgba(255,255,255,0.1); }`,
    jsCode: `let ms = 0, timer = null;
const display = document.getElementById('display');
const toggle = document.getElementById('toggle');
const reset = document.getElementById('reset');

toggle.onclick = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
    toggle.textContent = 'Start';
  } else {
    timer = setInterval(() => {
      ms += 100;
      display.textContent = (ms / 1000).toFixed(1) + 's';
    }, 100);
    toggle.textContent = 'Pause';
  }
};

reset.onclick = () => {
  clearInterval(timer);
  timer = null;
  ms = 0;
  display.textContent = '0.0s';
  toggle.textContent = 'Start';
};`,
  },
  {
    id: 'js-dom',
    title: 'JS DOM Manipulation',
    description: 'Live interactive list builder with DOM events.',
    language: 'html',
    code: '',
    htmlCode: `<section class="wrap">
  <h2>Todo List</h2>
  <form id="form">
    <input id="inp" placeholder="Add item..." autocomplete="off" />
    <button type="submit">Add</button>
  </form>
  <ul id="list"></ul>
</section>`,
    cssCode: `body { font-family: system-ui, sans-serif; background: #0f0f14; color: #f5f5f5; padding: 20px; }
.wrap { max-width: 360px; margin: 0 auto; }
form { display: flex; gap: 8px; margin-bottom: 12px; }
input { flex: 1; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.15); background: #1a1a24; color: #fff; }
button { background: #4f46e5; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; }
ul { list-style: none; padding: 0; display: grid; gap: 6px; }
li { background: #1a1a24; padding: 8px 12px; border-radius: 8px; cursor: pointer; }`,
    jsCode: `const form = document.getElementById('form');
const inp = document.getElementById('inp');
const list = document.getElementById('list');

form.onsubmit = (e) => {
  e.preventDefault();
  const val = inp.value.trim();
  if (!val) return;
  const li = document.createElement('li');
  li.textContent = val;
  li.onclick = () => li.remove();
  list.appendChild(li);
  inp.value = '';
};`,
  },
  {
    id: 'java-main',
    title: 'Java Main Class',
    description: 'OpenJDK 11 class with main() and Scanner-ready layout.',
    language: 'java',
    code: `public class Main {
    public static void main(String[] args) {
        int[] nums = {10, 20, 30, 40};
        int sum = 0;
        for (int n : nums) sum += n;
        System.out.println("Sum = " + sum);
    }
}
`,
  },
  {
    id: 'debug-bubble-sort',
    title: 'Debug: Array Bubble Sort',
    description: 'Step through sorting bars and watch indices i, j, and swaps animate live.',
    language: 'python',
    code: `arr = [34, 12, 48, 7, 25, 19]
n = len(arr)

for i in range(n):
    for j in range(0, n - i - 1):
        if arr[j] > arr[j + 1]:
            arr[j], arr[j + 1] = arr[j + 1], arr[j]

print("Sorted:", arr)
`,
  },
  {
    id: 'debug-recursion-tree',
    title: 'Debug: Fibonacci Recursion Tree',
    description: 'Watch recursive calls expand and unwind inside the Call Stack & Tree Visualizer.',
    language: 'python',
    code: `def fib(n):
    if n <= 1:
        return n
    left = fib(n - 1)
    right = fib(n - 2)
    return left + right

ans = fib(4)
print("fib(4) =", ans)
`,
  },
  {
    id: 'debug-c-pointers',
    title: 'Debug: C Pointers & Array',
    description: 'Inspect C stack variables, pointers, and heap allocation step-by-step.',
    language: 'c',
    code: `#include <stdio.h>

int main() {
    int nums[4] = {10, 20, 30, 40};
    int sum = 0;
    for (int i = 0; i < 4; i++) {
        sum += nums[i];
    }
    printf("Total = %d\\n", sum);
    return 0;
}
`,
  },
  {
    id: 'debug-smart-buggy-c',
    title: 'Smart Debug: Off-by-One Demo',
    description: 'Triggers Smart Debug predictive yellow gutter warning & crash/bounds guidance.',
    language: 'c',
    code: `#include <stdio.h>

int main() {
    int arr[5] = {10, 20, 30, 40, 50};
    int sum = 0;
    for (int i = 0; i <= 5; i++) {
        sum += arr[i];
    }
    printf("Sum = %d\\n", sum);
    return 0;
  }
`,
  },
  {
    id: 'ts-starter',
    title: 'TypeScript Interfaces',
    description: 'Typed arrays & functions with V8 Inspector debugging.',
    language: 'ts',
    code: `interface Item {
  name: string;
  price: number;
}

const cart: Item[] = [
  { name: "Notebook", price: 120 },
  { name: "Pen", price: 30 },
];

const total = cart.reduce((s, x) => s + x.price, 0);
console.log("Cart total:", total);
`,
  },
  {
    id: 'bash-script',
    title: 'Bash Loop & Variables',
    description: 'Step-by-step shell script execution with variable inspection.',
    language: 'bash',
    code: `sum=0
for n in 2 4 6 8; do
  sum=$((sum + n))
  echo "n=$n sum=$sum"
done
echo "Final: $sum"
`,
  },
  {
    id: 'sql-queries',
    title: 'SQL Table & Query Plan',
    description: 'In-memory SQLite table creation, inserts, and EXPLAIN QUERY PLAN stepping.',
    language: 'sql',
    code: `CREATE TABLE courses (id INTEGER PRIMARY KEY, name TEXT, enrolled INTEGER);
INSERT INTO courses VALUES (1, 'DSA', 120), (2, 'OS', 85), (3, 'DBMS', 95);
SELECT name, enrolled FROM courses WHERE enrolled >= 90 ORDER BY enrolled DESC;
`,
  },
  {
    id: 'rust-iter',
    title: 'Rust Ownership & Iterators',
    description: 'Clean Rust starter with Vec, iterators, and pattern matching.',
    language: 'rust',
    code: `fn main() {
    let nums = vec![2, 4, 6, 8, 10];
    let squares: Vec<i32> = nums.iter().map(|x| x * x).collect();
    println!("Squares: {:?}", squares);
}
`,
  },
  {
    id: 'go-concurrency',
    title: 'Go Slices & Goroutines',
    description: 'Fast Go starter using channels and goroutines.',
    language: 'go',
    code: `package main

import "fmt"

func main() {
	ch := make(chan int, 3)
	for i := 1; i <= 3; i++ {
		go func(v int) { ch <- v * v }(i)
	}
	sum := 0
	for i := 0; i < 3; i++ {
		sum += <-ch
	}
	fmt.Println("Parallel square sum:", sum)
}
`,
  },
  {
    id: 'ruby-blocks',
    title: 'Ruby Blocks & Enumerable',
    description: 'Expressive Ruby pipeline with map and sum.',
    language: 'ruby',
    code: `scores = [82, 91, 76, 95]
passed = scores.select { |s| s >= 80 }
puts "Passed (#{passed.length}): #{passed.join(', ')}"
`,
  },
  {
    id: 'php-arrays',
    title: 'PHP Array Pipeline',
    description: 'Clean PHP 8 CLI script with array_filter & json_encode.',
    language: 'php',
    code: `<?php
$nums = [1, 2, 3, 4, 5, 6];
$evens = array_values(array_filter($nums, fn($n) => $n % 2 === 0));
echo json_encode($evens) . "\\n";
`,
  },
];
