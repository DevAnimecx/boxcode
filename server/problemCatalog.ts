import { EXTRA_PROBLEMS_PART1 } from './problemCatalogExtra1.js';
import { EXTRA_PROBLEMS_PART2 } from './problemCatalogExtra2.js';

export type ProblemLevel = 'L1' | 'L2' | 'L3' | 'L4';

export interface CatalogEntry {
  num: number;
  id: string;
  title: string;
  level: ProblemLevel;
  topic: string;
  pattern: string;
  companies: string[];
  description?: string;
  constraints?: string[];
  examples?: Array<{ input: string; output: string; explanation?: string }>;
  testCases?: Array<{ stdin: string; expected_stdout: string; hidden?: boolean }>;
  hints?: [string, string, string];
  approach?: string;
  complexity?: { optimal_time: string; optimal_space: string; brute_time: string; brute_space: string };
  tips?: string[];
  solution?: string;
  isDaily?: boolean;
}

const slug = (num: number, title: string) =>
  `p_${String(num).padStart(3, '0')}_${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 36)}`;

function row(
  num: number,
  level: ProblemLevel,
  topic: string,
  title: string,
  pattern: string,
  companies: string[],
  extra: Partial<CatalogEntry> = {}
): CatalogEntry {
  return {
    num,
    id: slug(num, title),
    title,
    level,
    topic,
    pattern,
    companies,
    ...extra,
  };
}

export const PROBLEM_CATALOG: CatalogEntry[] = [
  // ================= L1 — BASIC (1..60) =================
  row(1, 'L1', 'Arrays', 'Two Sum', 'Hash map lookup', ['Amazon', 'Microsoft', 'Google', 'Meta'], {
    description:
      'Line 1: space-separated integers `nums`.\nLine 2: integer `target`.\nPrint the 0-based indices `i j` (i < j) of the two numbers that add up to `target`.',
    constraints: ['2 <= nums.length <= 10^4', '-10^9 <= nums[i] <= 10^9', 'Exactly one valid pair exists'],
    examples: [{ input: '2 7 11 15\n9', output: '0 1', explanation: 'nums[0] + nums[1] = 2 + 7 = 9' }],
    testCases: [
      { stdin: '2 7 11 15\n9\n', expected_stdout: '0 1\n' },
      { stdin: '3 2 4\n6\n', expected_stdout: '1 2\n' },
      { stdin: '3 3\n6\n', expected_stdout: '0 1\n', hidden: true },
      { stdin: '-1 -2 -3 -4 -5\n-8\n', expected_stdout: '2 4\n', hidden: true },
      { stdin: '1 2 3 4 5 6 7 8 9 10\n19\n', expected_stdout: '8 9\n', hidden: true },
    ],
    hints: [
      'A brute-force approach checks every pair (i, j). Can you do it in one pass?',
      'At index i, ask: have I already seen (target - nums[i])?',
      'Store value -> index in a hash map as you scan left to right.',
    ],
    approach: 'Hash map: iterate once, check if (target - num) is in seen map; if yes print both indices, else insert num -> i.',
    complexity: { optimal_time: 'O(n)', optimal_space: 'O(n)', brute_time: 'O(n²)', brute_space: 'O(1)' },
    tips: [
      'Amazon: Expect follow-up "what if there are multiple solutions? Return all pairs."',
      'Google: Follow-up "what if extra space is forbidden?" (O(n²) or sort + pointers).',
      'Meta: Often combined with "what if array is already sorted?" (two pointers O(1) space).',
    ],
    solution:
      'nums = list(map(int, input().split()))\ntarget = int(input())\nseen = {}\nfor i, x in enumerate(nums):\n    if target - x in seen:\n        print(seen[target - x], i)\n        break\n    seen[x] = i\n',
  }),
  row(2, 'L1', 'Arrays', "Maximum Subarray (Kadane's)", 'Prefix sum / DP', ['Amazon', 'Google', 'Flipkart'], {
    description: 'Read space-separated integers `nums`. Print the largest sum of any contiguous subarray.',
    examples: [{ input: '-2 1 -3 4 -1 2 1 -5 4', output: '6', explanation: '[4, -1, 2, 1] has sum 6.' }],
    testCases: [
      { stdin: '-2 1 -3 4 -1 2 1 -5 4\n', expected_stdout: '6\n' },
      { stdin: '1\n', expected_stdout: '1\n' },
      { stdin: '5 4 -1 7 8\n', expected_stdout: '23\n', hidden: true },
      { stdin: '-5 -2 -9\n', expected_stdout: '-2\n', hidden: true },
      { stdin: '-1 0 -2\n', expected_stdout: '0\n', hidden: true },
    ],
    hints: [
      'Track the best subarray ending at index i.',
      'Either extend the previous subarray (cur + x) or start fresh at x.',
      'cur = max(x, cur + x); best = max(best, cur).',
    ],
    complexity: { optimal_time: 'O(n)', optimal_space: 'O(1)', brute_time: 'O(n²)', brute_space: 'O(1)' },
    solution:
      'nums = list(map(int, input().split()))\ncur = best = nums[0]\nfor x in nums[1:]:\n    cur = max(x, cur + x)\n    best = max(best, cur)\nprint(best)\n',
  }),
  row(3, 'L1', 'Arrays', 'Rotate Array by K', 'In-place reversal', ['Microsoft', 'Apple'], {
    description: 'Line 1: space-separated integers. Line 2: integer K. Rotate array right by K steps and print space-separated.',
    testCases: [
      { stdin: '1 2 3 4 5 6 7\n3\n', expected_stdout: '5 6 7 1 2 3 4\n' },
      { stdin: '-1 -100 3 99\n2\n', expected_stdout: '3 99 -1 -100\n' },
      { stdin: '1 2\n5\n', expected_stdout: '2 1\n', hidden: true },
      { stdin: '10\n4\n', expected_stdout: '10\n', hidden: true },
      { stdin: '1 2 3 4\n0\n', expected_stdout: '1 2 3 4\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\nk = int(input()) % len(a)\nprint(*(a[-k:] + a[:-k] if k else a))\n',
  }),
  row(4, 'L1', 'Arrays', 'Find Duplicate in Array', "Floyd's cycle / hash", ['Amazon', 'Google'], {
    description: 'Read N+1 integers in range 1..N. Print the duplicate number.',
    testCases: [
      { stdin: '1 3 4 2 2\n', expected_stdout: '2\n' },
      { stdin: '3 1 3 4 2\n', expected_stdout: '3\n' },
      { stdin: '1 1\n', expected_stdout: '1\n', hidden: true },
      { stdin: '2 2 2 2 2\n', expected_stdout: '2\n', hidden: true },
      { stdin: '4 3 1 4 2\n', expected_stdout: '4\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\ns = set()\nfor x in a:\n    if x in s: print(x); break\n    s.add(x)\n',
  }),
  row(5, 'L1', 'Arrays', 'Move Zeroes to End', 'Two pointers', ['Amazon', 'TCS'], {
    description: 'Read space-separated integers. Move all 0s to the end while keeping relative order of non-zero elements.',
    testCases: [
      { stdin: '0 1 0 3 12\n', expected_stdout: '1 3 12 0 0\n' },
      { stdin: '0\n', expected_stdout: '0\n' },
      { stdin: '1 2 3\n', expected_stdout: '1 2 3\n', hidden: true },
      { stdin: '0 0 1\n', expected_stdout: '1 0 0\n', hidden: true },
      { stdin: '4 0 5 0 0 6\n', expected_stdout: '4 5 6 0 0 0\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\nnz = [x for x in a if x != 0]\nprint(*(nz + [0] * (len(a) - len(nz))))\n',
  }),
  row(6, 'L1', 'Arrays', 'Merge Two Sorted Arrays', 'Two pointers', ['Microsoft', 'TCS'], {
    description: 'Line 1: sorted integers A. Line 2: sorted integers B. Print merged sorted integers.',
    testCases: [
      { stdin: '1 2 3\n2 5 6\n', expected_stdout: '1 2 2 3 5 6\n' },
      { stdin: '1\n2\n', expected_stdout: '1 2\n' },
      { stdin: '-3 0 4\n-2 1 5\n', expected_stdout: '-3 -2 0 1 4 5\n', hidden: true },
      { stdin: '10 20\n1 2\n', expected_stdout: '1 2 10 20\n', hidden: true },
      { stdin: '5 5\n5 5\n', expected_stdout: '5 5 5 5\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\nb = list(map(int, input().split()))\nprint(*sorted(a + b))\n',
  }),
  row(7, 'L1', 'Arrays', 'Best Time to Buy/Sell Stock', 'Tracking min', ['Amazon', 'Google', 'Meta'], {
    description: 'Read daily stock prices. Print the maximum profit from one buy and one later sell (0 if none).',
    testCases: [
      { stdin: '7 1 5 3 6 4\n', expected_stdout: '5\n' },
      { stdin: '7 6 4 3 1\n', expected_stdout: '0\n' },
      { stdin: '1 2\n', expected_stdout: '1\n', hidden: true },
      { stdin: '5\n', expected_stdout: '0\n', hidden: true },
      { stdin: '2 4 1 7\n', expected_stdout: '6\n', hidden: true },
    ],
    solution:
      'p = list(map(int, input().split()))\nmn, best = p[0], 0\nfor x in p:\n    mn = min(mn, x)\n    best = max(best, x - mn)\nprint(best)\n',
  }),
  row(8, 'L1', 'Arrays', 'Product of Array Except Self', 'Prefix/suffix', ['Amazon', 'Meta', 'Apple'], {
    description: 'Read space-separated integers. Print array where output[i] is product of all elements except nums[i].',
    testCases: [
      { stdin: '1 2 3 4\n', expected_stdout: '24 12 8 6\n' },
      { stdin: '-1 1 0 -3 3\n', expected_stdout: '0 0 9 0 0\n' },
      { stdin: '2 3\n', expected_stdout: '3 2\n', hidden: true },
      { stdin: '0 0 5\n', expected_stdout: '0 0 0\n', hidden: true },
      { stdin: '1 1 1 1\n', expected_stdout: '1 1 1 1\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\nn = len(a)\nres = [1] * n\np = 1\nfor i in range(n):\n    res[i] = p; p *= a[i]\ns = 1\nfor i in range(n - 1, -1, -1):\n    res[i] *= s; s *= a[i]\nprint(*res)\n',
  }),
  row(9, 'L1', 'Arrays', 'Contains Duplicate', 'Hash set', ['TCS', 'Infosys', 'Amazon'], {
    description: 'Read space-separated integers. Print `true` if any value appears at least twice, else `false`.',
    testCases: [
      { stdin: '1 2 3 1\n', expected_stdout: 'true\n' },
      { stdin: '1 2 3 4\n', expected_stdout: 'false\n' },
      { stdin: '1 1 1 3 3 4 3 2 4 2\n', expected_stdout: 'true\n', hidden: true },
      { stdin: '99\n', expected_stdout: 'false\n', hidden: true },
      { stdin: '-1 -1\n', expected_stdout: 'true\n', hidden: true },
    ],
    solution: 'a = input().split()\nprint("true" if len(a) != len(set(a)) else "false")\n',
  }),
  row(10, 'L1', 'Arrays', 'Majority Element (Boyer-Moore)', 'Voting', ['Google', 'Amazon'], {
    description: 'Read space-separated integers where one element appears > N/2 times. Print the majority element.',
    testCases: [
      { stdin: '3 2 3\n', expected_stdout: '3\n' },
      { stdin: '2 2 1 1 1 2 2\n', expected_stdout: '2\n' },
      { stdin: '1\n', expected_stdout: '1\n', hidden: true },
      { stdin: '6 5 5\n', expected_stdout: '5\n', hidden: true },
      { stdin: '9 9 9 1 2\n', expected_stdout: '9\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\ncand = cnt = 0\nfor x in a:\n    if cnt == 0: cand = x\n    cnt += 1 if x == cand else -1\nprint(cand)\n',
  }),
  row(11, 'L1', 'Arrays', 'Next Permutation', 'In-place swap', ['Microsoft', 'Apple']),
  row(12, 'L1', 'Arrays', 'Trapping Rain Water (Simplified: 1D)', 'Two pointers', ['Amazon', 'Google', 'Adobe']),
  row(13, 'L1', 'Arrays', 'Spiral Matrix', 'Boundary traversal', ['Apple', 'Amazon', 'TCS']),
  row(14, 'L1', 'Arrays', 'Set Matrix Zeroes', 'In-place marking', ['Amazon', 'Microsoft']),
  row(15, 'L1', 'Arrays', '3Sum (Sort + Two Pointers)', 'Sort + pointers', ['Amazon', 'Apple', 'Google']),

  row(16, 'L1', 'Strings', 'Valid Anagram', 'Frequency count', ['Amazon', 'Microsoft', 'TCS'], {
    description: 'Read two words on separate lines. Print `true` if anagrams, else `false`.',
    testCases: [
      { stdin: 'anagram\nnagaram\n', expected_stdout: 'true\n' },
      { stdin: 'rat\ncar\n', expected_stdout: 'false\n' },
      { stdin: 'listen\nsilent\n', expected_stdout: 'true\n', hidden: true },
      { stdin: 'a\nab\n', expected_stdout: 'false\n', hidden: true },
      { stdin: 'aabb\nbaba\n', expected_stdout: 'true\n', hidden: true },
    ],
    solution: 'a = sorted(input().strip())\nb = sorted(input().strip())\nprint("true" if a == b else "false")\n',
  }),
  row(17, 'L1', 'Strings', 'Reverse Words in a String', 'Split + reverse', ['Microsoft', 'Apple', 'TCS'], {
    description: 'Read a sentence and print its words in reverse order separated by a single space.',
    testCases: [
      { stdin: 'the sky is blue\n', expected_stdout: 'blue is sky the\n' },
      { stdin: '  hello   world  \n', expected_stdout: 'world hello\n' },
      { stdin: 'a good example\n', expected_stdout: 'example good a\n', hidden: true },
      { stdin: 'boxcode\n', expected_stdout: 'boxcode\n', hidden: true },
      { stdin: 'one two\n', expected_stdout: 'two one\n', hidden: true },
    ],
    solution: 'print(" ".join(input().split()[::-1]))\n',
  }),
  row(18, 'L1', 'Strings', 'Longest Common Prefix', 'Vertical scan', ['Amazon', 'Google', 'TCS'], {
    description: 'Read space-separated words. Print their longest common prefix (or empty line if none).',
    testCases: [
      { stdin: 'flower flow flight\n', expected_stdout: 'fl\n' },
      { stdin: 'dog racecar car\n', expected_stdout: '\n' },
      { stdin: 'interspecies interstellar interstate\n', expected_stdout: 'inters\n', hidden: true },
      { stdin: 'alone\n', expected_stdout: 'alone\n', hidden: true },
      { stdin: 'ab a\n', expected_stdout: 'a\n', hidden: true },
    ],
    solution:
      'w = input().split()\npref = w[0]\nfor s in w[1:]:\n    while not s.startswith(pref): pref = pref[:-1]\nprint(pref)\n',
  }),
  row(19, 'L1', 'Strings', 'Valid Palindrome (II)', 'Two pointers', ['Meta', 'Apple']),
  row(20, 'L1', 'Strings', 'String to Integer (atoi)', 'Parsing', ['Amazon', 'Microsoft']),
  row(21, 'L1', 'Strings', 'Count and Say', 'Simulation', ['Microsoft', 'TCS']),
  row(22, 'L1', 'Strings', 'Zigzag Conversion', 'Row simulation', ['Amazon', 'TCS']),
  row(23, 'L1', 'Strings', 'Roman to Integer', 'Mapping + scan', ['Apple', 'TCS', 'Infosys']),
  row(24, 'L1', 'Strings', 'Integer to Roman', 'Greedy subtraction', ['TCS', 'Wipro']),
  row(25, 'L1', 'Strings', 'Valid Parentheses', 'Stack', ['Microsoft', 'Amazon', 'Meta'], {
    description: 'Read a string of `()[]{}`. Print `true` if valid, else `false`.',
    testCases: [
      { stdin: '()\n', expected_stdout: 'true\n' },
      { stdin: '()[]{}\n', expected_stdout: 'true\n' },
      { stdin: '(]\n', expected_stdout: 'false\n', hidden: true },
      { stdin: '([)]\n', expected_stdout: 'false\n', hidden: true },
      { stdin: '{[]}\n', expected_stdout: 'true\n', hidden: true },
    ],
    solution:
      's = input().strip()\nst = []\np = {")":"(", "]":"[", "}":"{"}\nok = True\nfor c in s:\n    if c in "([{": st.append(c)\n    elif not st or st.pop() != p.get(c): ok = False; break\nprint("true" if ok and not st else "false")\n',
  }),
  row(26, 'L1', 'Strings', 'Generate Parentheses (n=1,2,3)', 'Backtracking (basic)', ['Google', 'Amazon']),
  row(27, 'L1', 'Strings', 'Length of Last Word', 'Traversal', ['TCS', 'Infosys', 'Wipro'], {
    description: 'Read a line of words and print the length of the last word.',
    testCases: [
      { stdin: 'Hello World\n', expected_stdout: '5\n' },
      { stdin: '   fly me   to   the moon  \n', expected_stdout: '4\n' },
      { stdin: 'luffy is still joyboy\n', expected_stdout: '6\n', hidden: true },
      { stdin: 'a\n', expected_stdout: '1\n', hidden: true },
      { stdin: 'box code\n', expected_stdout: '4\n', hidden: true },
    ],
    solution: 'print(len(input().strip().split()[-1]))\n',
  }),

  row(28, 'L1', 'Linked Lists', 'Reverse Linked List', 'Iterative', ['Microsoft', 'Apple', 'Amazon']),
  row(29, 'L1', 'Linked Lists', 'Detect Cycle in List', "Floyd's", ['Amazon', 'Google', 'Microsoft']),
  row(30, 'L1', 'Linked Lists', 'Merge Two Sorted Lists', 'Two pointers', ['Microsoft', 'Amazon', 'TCS']),
  row(31, 'L1', 'Linked Lists', 'Remove Nth Node from End', 'Fast/slow', ['Amazon', 'Microsoft']),
  row(32, 'L1', 'Linked Lists', 'Palindrome Linked List', 'Reverse half', ['Amazon', 'TCS']),
  row(33, 'L1', 'Linked Lists', 'Add Two Numbers', 'Digit-by-digit', ['Microsoft', 'Google', 'Amazon']),
  row(34, 'L1', 'Linked Lists', 'Remove Duplicates from Sorted List', 'Single pass', ['TCS', 'Infosys']),
  row(35, 'L1', 'Linked Lists', 'Swap Nodes in Pairs', 'Pointer manipulation', ['Microsoft', 'Apple']),

  row(36, 'L1', 'Stacks & Queues', 'Min Stack', 'Auxiliary stack', ['Microsoft', 'Amazon', 'Meta']),
  row(37, 'L1', 'Stacks & Queues', 'Implement Queue using Stacks', 'Two stacks', ['Apple', 'Amazon']),
  row(38, 'L1', 'Stacks & Queues', 'Implement Stack using Queues', 'Two queues', ['Apple', 'Amazon']),
  row(39, 'L1', 'Stacks & Queues', 'Daily Temperatures (Monotonic Stack)', 'Stack', ['Adobe', 'Amazon', 'Flipkart']),
  row(40, 'L1', 'Stacks & Queues', 'Sliding Window Maximum (Simplified: fixed k)', 'Deque', ['Amazon', 'Google', 'Meta']),

  row(41, 'L1', 'Trees & BST', 'Maximum Depth of Binary Tree', 'Recursive DFS', ['Apple', 'Amazon', 'TCS']),
  row(42, 'L1', 'Trees & BST', 'Invert Binary Tree', 'Recursive swap', ['Meta', 'Google', 'Amazon']),
  row(43, 'L1', 'Trees & BST', 'Validate BST', 'Range check', ['Apple', 'Amazon', 'Microsoft']),
  row(44, 'L1', 'Trees & BST', 'Binary Tree Level Order Traversal', 'BFS', ['Microsoft', 'Amazon', 'TCS']),

  row(45, 'L1', 'Binary Search', 'Binary Search (Basic)', 'Standard', ['TCS', 'Infosys', 'Wipro'], {
    description: 'Line 1: sorted space-separated integers. Line 2: target. Print 0-based index or -1.',
    testCases: [
      { stdin: '-1 0 3 5 9 12\n9\n', expected_stdout: '4\n' },
      { stdin: '-1 0 3 5 9 12\n2\n', expected_stdout: '-1\n' },
      { stdin: '5\n5\n', expected_stdout: '0\n', hidden: true },
      { stdin: '1 2 3 4\n1\n', expected_stdout: '0\n', hidden: true },
      { stdin: '1 2 3 4\n4\n', expected_stdout: '3\n', hidden: true },
    ],
    solution:
      'a = list(map(int, input().split()))\nt = int(input())\nlo, hi, ans = 0, len(a) - 1, -1\nwhile lo <= hi:\n    m = (lo + hi) // 2\n    if a[m] == t: ans = m; break\n    if a[m] < t: lo = m + 1\n    else: hi = m - 1\nprint(ans)\n',
  }),
  row(46, 'L1', 'Binary Search', 'Search Insert Position', 'Modified binary search', ['Amazon', 'Microsoft']),

  row(47, 'L1', 'Hashing', 'Top K Frequent Elements', 'Hash + bucket', ['Amazon', 'Meta', 'Twitter']),
  row(48, 'L1', 'Hashing', 'Group Anagrams (Basic)', 'Hash with sorted key', ['Microsoft', 'Meta', 'Amazon']),
  row(49, 'L1', 'Hashing', 'Subarray Sum Equals K', 'Prefix sum + hash', ['Amazon', 'Google', 'Flipkart']),
  row(50, 'L1', 'Hashing', 'First Unique Character', 'Hash + queue', ['TCS', 'Infosys']),

  row(51, 'L1', 'Bit Manipulation', 'Single Number (XOR)', 'Bitwise XOR', ['Apple', 'Amazon', 'Google'], {
    description: 'Every element appears twice except one. Print that single element.',
    testCases: [
      { stdin: '2 2 1\n', expected_stdout: '1\n' },
      { stdin: '4 1 2 1 2\n', expected_stdout: '4\n' },
      { stdin: '1\n', expected_stdout: '1\n', hidden: true },
      { stdin: '-1 3 -1\n', expected_stdout: '3\n', hidden: true },
      { stdin: '7 9 7 9 42\n', expected_stdout: '42\n', hidden: true },
    ],
    solution: 'ans = 0\nfor x in map(int, input().split()): ans ^= x\nprint(ans)\n',
  }),
  row(52, 'L1', 'Bit Manipulation', 'Number of 1 Bits', 'Count bits', ['Apple', 'Microsoft'], {
    description: 'Read a non-negative integer N and print its Hamming weight (number of 1 bits).',
    testCases: [
      { stdin: '11\n', expected_stdout: '3\n' },
      { stdin: '128\n', expected_stdout: '1\n' },
      { stdin: '0\n', expected_stdout: '0\n', hidden: true },
      { stdin: '15\n', expected_stdout: '4\n', hidden: true },
      { stdin: '1023\n', expected_stdout: '10\n', hidden: true },
    ],
    solution: 'print(bin(int(input())).count("1"))\n',
  }),
  row(53, 'L1', 'Bit Manipulation', 'Power of Two', 'Bit trick', ['Apple', 'Amazon', 'TCS'], {
    description: 'Read integer N. Print `true` if power of two, else `false`.',
    testCases: [
      { stdin: '1\n', expected_stdout: 'true\n' },
      { stdin: '16\n', expected_stdout: 'true\n' },
      { stdin: '3\n', expected_stdout: 'false\n', hidden: true },
      { stdin: '0\n', expected_stdout: 'false\n', hidden: true },
      { stdin: '-8\n', expected_stdout: 'false\n', hidden: true },
    ],
    solution: 'n = int(input())\nprint("true" if n > 0 and (n & (n - 1)) == 0 else "false")\n',
  }),

  row(54, 'L1', 'Math / Others', 'FizzBuzz', 'Modulo', ['TCS', 'Infosys', 'Wipro'], {
    description: 'Read N and print space-separated FizzBuzz from 1 to N.',
    testCases: [
      { stdin: '3\n', expected_stdout: '1 2 Fizz\n' },
      { stdin: '5\n', expected_stdout: '1 2 Fizz 4 Buzz\n' },
      { stdin: '15\n', expected_stdout: '1 2 Fizz 4 Buzz Fizz 7 8 Fizz Buzz 11 Fizz 13 14 FizzBuzz\n', hidden: true },
      { stdin: '1\n', expected_stdout: '1\n', hidden: true },
      { stdin: '6\n', expected_stdout: '1 2 Fizz 4 Buzz Fizz\n', hidden: true },
    ],
    solution:
      'n = int(input())\nprint(" ".join("FizzBuzz" if i%15==0 else "Fizz" if i%3==0 else "Buzz" if i%5==0 else str(i) for i in range(1, n+1)))\n',
  }),
  row(55, 'L1', 'Math / Others', 'Climbing Stairs', 'Basic DP / recursion', ['Google', 'Amazon', 'TCS'], {
    description: 'Read N (1..45). You climb 1 or 2 steps at a time. Print distinct ways to reach the top.',
    testCases: [
      { stdin: '2\n', expected_stdout: '2\n' },
      { stdin: '3\n', expected_stdout: '3\n' },
      { stdin: '5\n', expected_stdout: '8\n', hidden: true },
      { stdin: '1\n', expected_stdout: '1\n', hidden: true },
      { stdin: '10\n', expected_stdout: '89\n', hidden: true },
    ],
    solution: 'n = int(input())\na, b = 1, 1\nfor _ in range(n): a, b = b, a + b\nprint(a)\n',
  }),

  row(56, 'L1', 'Greedy', 'Jump Game (Can you reach end?)', 'Greedy reach', ['Amazon', 'Google', 'Meta']),
  row(57, 'L1', 'Graphs', 'Number of Islands (Simplified: small grid)', 'DFS/BFS flood fill', ['Meta', 'Google', 'Amazon', 'LinkedIn']),
  row(58, 'L1', 'Graphs', 'Valid Word Square', 'Grid check', ['TCS', 'Infosys']),
  row(59, 'L1', 'Dynamic Programming', 'Coin Change (Min coins, small)', '1D DP', ['Google', 'Amazon', 'Dropbox']),
  row(60, 'L1', 'Dynamic Programming', 'House Robber (Linear)', '1D DP', ['Google', 'Amazon', 'TCS']),

  // ================= L2 — EASY (61..132) =================
  row(61, 'L2', 'Arrays', '4Sum', 'Sort + two pointers', ['Amazon', 'Microsoft']),
  row(62, 'L2', 'Arrays', 'Trapping Rain Water (Full)', 'Two pointers / prefix', ['Amazon', 'Google', 'Adobe', 'Flipkart']),
  row(63, 'L2', 'Arrays', 'Merge Intervals', 'Sort + linear scan', ['Amazon', 'Meta', 'Stripe', 'Google']),
  row(64, 'L2', 'Arrays', 'Insert Interval', 'Sort + merge', ['Amazon', 'Meta', 'Stripe']),
  row(65, 'L2', 'Arrays', 'Meeting Rooms II (Min rooms)', 'Sweep line / heap', ['Amazon', 'Google', 'Microsoft']),
  row(66, 'L2', 'Arrays', 'Kth Largest Element in Array', 'Quickselect / heap', ['Uber', 'Amazon', 'Google']),
  row(67, 'L2', 'Arrays', 'Sort Colors (Dutch National Flag)', '3-way partition', ['Microsoft', 'Amazon', 'TCS']),
  row(68, 'L2', 'Arrays', 'Find Minimum in Rotated Sorted Array', 'Binary search', ['Amazon', 'Google', 'Microsoft']),
  row(69, 'L2', 'Arrays', 'Product of Array Except Self (With Zeros)', 'Edge case handling', ['Amazon', 'Meta']),
  row(70, 'L2', 'Arrays', 'Maximum Product Subarray', 'DP / tracking max-min', ['Amazon', 'Google', 'Microsoft']),
  row(71, 'L2', 'Arrays', 'Contiguous Array (Equal 0s and 1s)', 'Prefix sum + hash', ['Amazon', 'Google']),
  row(72, 'L2', 'Arrays', 'Shortest Unsorted Continuous Subarray', 'Track boundaries', ['Amazon', 'Google', 'Meta']),
  row(73, 'L2', 'Arrays', 'H-Index', 'Sort / binary search', ['Google', 'Amazon', 'TCS']),
  row(74, 'L2', 'Arrays', 'Divide Two Integers (No /)', 'Bitwise shift', ['Microsoft', 'Apple']),

  row(75, 'L2', 'Strings', 'Longest Substring Without Repeating Characters', 'Sliding window + hash', ['Netflix', 'Microsoft', 'Amazon', 'Google']),
  row(76, 'L2', 'Strings', 'Minimum Window Substring', 'Sliding window + hash', ['Amazon', 'Google', 'Meta']),
  row(77, 'L2', 'Strings', 'Longest Palindromic Substring', 'Expand around center / DP', ['Amazon', 'Google', 'Microsoft']),
  row(78, 'L2', 'Strings', 'Text Justification', 'Parsing + padding', ['Amazon', 'Microsoft']),
  row(79, 'L2', 'Strings', 'Encode/Decode String (Length Prefix)', 'Serialization', ['Amazon', 'Google']),
  row(80, 'L2', 'Strings', 'Find All Anagrams in a String', 'Sliding window + freq', ['Amazon', 'Google', 'Meta']),
  row(81, 'L2', 'Strings', 'Reorganize String (No Adjacent Same)', 'Greedy + heap', ['Amazon', 'Google', 'Meta']),
  row(82, 'L2', 'Strings', 'Shortest Palindrome (Prepend Min Chars)', 'KMP / Manacher', ['Google', 'Amazon']),
  row(83, 'L2', 'Strings', 'Wildcard Matching (Basic: * and ?)', 'Two pointers / DP', ['Google', 'Amazon', 'Microsoft']),
  row(84, 'L2', 'Strings', 'Count Substrings with Equal 0s and 1s', 'Prefix / scan', ['Amazon', 'Google']),

  row(85, 'L2', 'Linked Lists', 'Reverse Linked List II (Between m and n)', 'Pointer manipulation', ['Microsoft', 'Amazon']),
  row(86, 'L2', 'Linked Lists', 'Remove Duplicates from Sorted List II', 'Sentinel + skip', ['Amazon', 'TCS']),
  row(87, 'L2', 'Linked Lists', 'Partition List (Around x)', 'Two lists + merge', ['Amazon', 'Microsoft']),
  row(88, 'L2', 'Linked Lists', 'Copy List with Random Pointer', 'Hash map', ['Amazon', 'Google', 'Microsoft']),
  row(89, 'L2', 'Linked Lists', 'Flatten 2D Matrix (Row by Row)', 'Traversal', ['Amazon', 'TCS']),
  row(90, 'L2', 'Linked Lists', 'Intersection of Two Linked Lists', 'Two pointers', ['Amazon', 'Google', 'Microsoft']),
  row(91, 'L2', 'Linked Lists', 'Reorder List (L0->Ln->L1->Ln-1)', 'Find mid + reverse + merge', ['Amazon', 'Microsoft']),
  row(92, 'L2', 'Linked Lists', 'LRU Cache (Design)', 'Hash + doubly linked list', ['Amazon', 'Meta', 'Google', 'Microsoft', 'Uber']),

  row(93, 'L2', 'Stacks & Queues', 'Largest Rectangle in Histogram', 'Monotonic stack', ['Adobe', 'Amazon', 'Google', 'Flipkart']),
  row(94, 'L2', 'Stacks & Queues', 'Online Stock Span', 'Monotonic stack', ['Amazon', 'Google', 'Meta']),
  row(95, 'L2', 'Stacks & Queues', 'Evaluate Reverse Polish Notation', 'Stack', ['Amazon', 'Microsoft', 'TCS']),
  row(96, 'L2', 'Stacks & Queues', 'Car Fleet', 'Sort + stack', ['Amazon', 'Google']),
  row(97, 'L2', 'Stacks & Queues', 'Sliding Window Median', 'Two heaps / balanced BST', ['Amazon', 'Google', 'Meta']),
  row(98, 'L2', 'Stacks & Queues', 'First Negative Integer in Every Window', 'Deque / two pointers', ['Amazon', 'TCS', 'Flipkart']),

  row(99, 'L2', 'Trees & BST', 'Diameter of Binary Tree', 'DFS + track max', ['Meta', 'Salesforce', 'Google', 'Amazon']),
  row(100, 'L2', 'Trees & BST', 'Binary Tree Right Side View', 'BFS (last in level)', ['Amazon', 'Google', 'Meta']),
  row(101, 'L2', 'Trees & BST', 'Lowest Common Ancestor of Binary Tree', 'Recursive DFS', ['Meta', 'Amazon', 'Google', 'Microsoft']),
  row(102, 'L2', 'Trees & BST', 'Serialize and Deserialize Binary Tree', 'Pre-order + null markers', ['Google', 'Amazon', 'Meta']),
  row(103, 'L2', 'Trees & BST', 'Binary Tree Zigzag Level Order', 'BFS + reverse odd levels', ['Salesforce', 'Amazon', 'TCS']),
  row(104, 'L2', 'Trees & BST', 'Path Sum III (All Paths)', 'DFS + prefix sum', ['Google', 'Amazon', 'Microsoft']),
  row(105, 'L2', 'Trees & BST', 'Construct Binary Tree from Preorder + Inorder', 'Recursive split', ['Amazon', 'Google', 'Microsoft']),
  row(106, 'L2', 'Trees & BST', 'BST Iterator (In-order O(1) Amortized)', 'Stack-based iteration', ['Amazon', 'Google']),

  row(107, 'L2', 'Graphs', 'Number of Islands (Full)', 'DFS/BFS flood fill', ['Meta', 'Google', 'Amazon', 'LinkedIn']),
  row(108, 'L2', 'Graphs', 'Clone Graph', 'BFS/DFS + hash', ['LinkedIn', 'Amazon', 'Google']),
  row(109, 'L2', 'Graphs', 'Rotting Oranges (Multi-source BFS)', 'BFS', ['Amazon', 'Google', 'Meta']),
  row(110, 'L2', 'Graphs', 'Course Schedule (Topological Sort)', "Kahn's algorithm", ['Google', 'LinkedIn', 'Amazon']),

  row(111, 'L2', 'Dynamic Programming', 'Longest Increasing Subsequence (O(n log n))', 'DP + binary search', ['Google', 'Amazon', 'Meta']),
  row(112, 'L2', 'Dynamic Programming', 'Word Break', '1D DP + hash', ['Apple', 'Google', 'Amazon']),
  row(113, 'L2', 'Dynamic Programming', 'Unique Paths (Grid)', '2D DP', ['Google', 'Amazon', 'TCS']),
  row(114, 'L2', 'Dynamic Programming', 'Coin Change II (Count Ways)', '1D DP', ['Google', 'Amazon', 'Dropbox']),
  row(115, 'L2', 'Dynamic Programming', 'Regular Expression Matching (Basic)', '2D DP', ['Google', 'Amazon', 'Microsoft']),
  row(116, 'L2', 'Dynamic Programming', 'Edit Distance (Levenshtein)', '2D DP', ['Dropbox', 'Google', 'Amazon']),

  row(117, 'L2', 'Binary Search', 'Search in Rotated Sorted Array', 'Modified binary search', ['Amazon', 'Google', 'Microsoft', 'Meta']),
  row(118, 'L2', 'Binary Search', 'Find First and Last Position of Element', 'Lower/upper bound', ['Amazon', 'Google', 'Microsoft']),
  row(119, 'L2', 'Binary Search', 'Koko Eating Bananas', 'Binary search on answer', ['Google', 'Amazon']),
  row(120, 'L2', 'Binary Search', 'Peak Element in 2D Grid', 'Binary search on rows', ['Google', 'Amazon']),

  row(121, 'L2', 'Hashing', 'Top K Frequent Words (Tie-breaking)', 'Hash + heap', ['Twitter', 'Amazon', 'Google']),
  row(122, 'L2', 'Hashing', 'Subarray Product Less Than K', 'Sliding window / binary search', ['Amazon', 'Google']),
  row(123, 'L2', 'Hashing', 'Design HashMap (From Scratch)', 'Open addressing / chaining', ['Amazon', 'Google', 'Microsoft']),

  row(124, 'L2', 'Greedy', 'Gas Station (Find Starting Point)', 'Greedy', ['Amazon', 'Google', 'Microsoft']),
  row(125, 'L2', 'Greedy', 'Non-overlapping Intervals (Min Removals)', 'Sort by end + greedy', ['Amazon', 'Google', 'Meta']),
  row(126, 'L2', 'Greedy', 'Task Scheduler (Min Intervals)', 'Greedy + frequency', ['Amazon', 'Google', 'Meta']),

  row(127, 'L2', 'Backtracking', 'Permutations (All)', 'Backtracking', ['Airbnb', 'Amazon', 'Google', 'Microsoft']),
  row(128, 'L2', 'Backtracking', 'Combination Sum (Unlimited Use)', 'Backtracking + sort', ['Amazon', 'Google', 'Microsoft']),

  row(129, 'L2', 'Bit Manipulation', 'Single Number II (Thrice)', 'Bit counting', ['Apple', 'Google']),
  row(130, 'L2', 'Bit Manipulation', 'Missing Number (XOR)', 'Bitwise', ['TCS', 'Amazon', 'Microsoft']),

  row(131, 'L2', 'Math / Others', 'Pow(x, n) (Fast Exponentiation)', 'Divide and conquer', ['Amazon', 'Microsoft', 'Apple']),
  row(132, 'L2', 'Dynamic Programming', 'Longest Palindromic Subsequence', '2D DP', ['Google', 'Amazon']),

  // ================= L3 — MEDIUM (133..212) =================
  row(133, 'L3', 'Arrays', 'Sliding Window Maximum (Deque)', 'Monotonic deque', ['Amazon', 'Google', 'Meta', 'Netflix']),
  row(134, 'L3', 'Arrays', 'Merge K Sorted Lists (Heap)', 'Min-heap', ['Google', 'Amazon', 'Microsoft']),
  row(135, 'L3', 'Arrays', 'Reorder Data in Log Files', 'Sort with comparator', ['Amazon', 'Microsoft']),
  row(136, 'L3', 'Arrays', 'Minimum Window Substring (Optimized)', 'Sliding window + early exit', ['Amazon', 'Google', 'Meta']),
  row(137, 'L3', 'Arrays', '4Sum II (Two Hash Maps)', 'Hash + two sum', ['Google', 'Amazon']),
  row(138, 'L3', 'Arrays', 'Shortest Subarray with Sum at Least K', 'Monotonic deque + prefix', ['Google', 'Amazon', 'Meta']),
  row(139, 'L3', 'Arrays', 'Maximum Average Subarray I', 'Sliding window', ['Amazon', 'TCS', 'Flipkart']),
  row(140, 'L3', 'Arrays', 'Find K Pairs with Smallest Sums', 'Heap', ['Amazon', 'Google']),
  row(141, 'L3', 'Arrays', 'Number of Submatrices with All Ones', '2D prefix / DP', ['Google', 'Amazon']),
  row(142, 'L3', 'Arrays', 'Paint Fence (DP on Array)', '1D DP with constraint', ['Amazon', 'Google']),
  row(143, 'L3', 'Arrays', 'Best Time to Buy/Sell Stock with Cooldown', 'State DP', ['Amazon', 'Google', 'Meta']),
  row(144, 'L3', 'Arrays', 'Maximum Score from Multiplication Ops', 'Interval DP', ['Google', 'Amazon']),

  row(145, 'L3', 'Strings', 'Minimum Remove to Make Valid Parentheses', 'Stack (push indices)', ['Meta', 'Amazon'], {
    isDaily: true,
    description:
      'Given a string s of `(`, `)` and lowercase English letters, remove the minimum number of parentheses so that the resulting string is valid. Return the valid string.',
    testCases: [
      { stdin: 'lee(t(c)o)de)\n', expected_stdout: 'lee(t(c)o)de\n' },
      { stdin: 'a)b(c)d\n', expected_stdout: 'ab(c)d\n' },
      { stdin: '))((\n', expected_stdout: '\n', hidden: true },
      { stdin: '(a(b(c)d)\n', expected_stdout: 'a(b(c)d)\n', hidden: true },
      { stdin: '((abc))\n', expected_stdout: '((abc))\n', hidden: true },
    ],
    hints: [
      'Track unmatched opening parenthesis indices on a stack.',
      'Mark unmatched closing `)` indices for removal immediately; after scan, mark remaining stack indices.',
      'Rebuild the string skipping all marked indices.',
    ],
    tips: [
      'Meta (95%+ on-site frequency): Can you do it in O(1) extra space with a forward and backward pass?',
    ],
    solution:
      's = list(input().rstrip("\\n"))\nst = []\nfor i, c in enumerate(s):\n    if c == "(": st.append(i)\n    elif c == ")":\n        if st: st.pop()\n        else: s[i] = ""\nfor i in st: s[i] = ""\nprint("".join(s))\n',
  }),
  row(146, 'L3', 'Strings', 'Interleaving String', '2D DP', ['Google', 'Amazon', 'Microsoft']),
  row(147, 'L3', 'Strings', 'Distinct Subsequences', '2D DP', ['Google', 'Amazon', 'Dropbox']),
  row(148, 'L3', 'Strings', 'Implement Trie (Prefix Tree)', 'Trie', ['Twitter', 'Amazon', 'Google', 'Meta']),
  row(149, 'L3', 'Strings', 'Word Search (Grid Backtracking)', 'DFS + backtracking', ['Amazon', 'Google', 'Meta']),
  row(150, 'L3', 'Strings', 'Encode and Decode TinyURL', 'Hash map + base62', ['Amazon', 'Google']),
  row(151, 'L3', 'Strings', 'Palindrome Partitioning', 'DP + backtracking', ['Amazon', 'Google']),
  row(152, 'L3', 'Strings', 'Minimum ASCII Delete Sum for Two Strings', '2D DP', ['Google', 'Amazon']),

  row(153, 'L3', 'Linked Lists', 'Reverse Nodes in k-Group', 'Recursive / iterative', ['Amazon', 'Microsoft', 'Google']),
  row(154, 'L3', 'Linked Lists', 'Design Circular Deque', 'Array-based / linked', ['Amazon', 'Google']),
  row(155, 'L3', 'Linked Lists', 'Flatten Multilevel Doubly Linked List', 'Stack / pointer', ['Amazon', 'Google']),
  row(156, 'L3', 'Linked Lists', 'Odd Even Linked List Reorganization', 'Two lists + merge', ['Amazon', 'TCS']),
  row(157, 'L3', 'Linked Lists', 'Design Front Middle Back Queue', 'Doubly linked list', ['Amazon', 'Google', 'Meta']),
  row(158, 'L3', 'Linked Lists', 'Shifting Letters (Cumulative Shift)', 'Prefix sum + mod', ['Amazon', 'Google']),

  row(159, 'L3', 'Stacks & Queues', 'Skyline Problem (Merge + Sweep)', 'Sweep line + heap', ['Google', 'Amazon', 'Meta']),
  row(160, 'L3', 'Stacks & Queues', 'Asteroid Collision', 'Stack', ['Amazon', 'Google']),
  row(161, 'L3', 'Stacks & Queues', 'Remove K Digits', 'Monotonic stack', ['Amazon', 'Google', 'Meta']),
  row(162, 'L3', 'Stacks & Queues', 'Online Median (Two Heaps)', 'Max-heap + Min-heap', ['Google', 'Amazon', 'Meta', 'Netflix']),
  row(163, 'L3', 'Stacks & Queues', 'Min Cost to Connect All Points (MST)', "Prim's / Kruskal", ['Meta', 'Google', 'Amazon']),
  row(164, 'L3', 'Stacks & Queues', 'Rectangles Fitting in Each Box', 'Binary search + sort', ['Amazon', 'Google']),

  row(165, 'L3', 'Trees & BST', 'Binary Tree Maximum Path Sum', 'DFS + global max', ['Amazon', 'Google', 'Meta', 'Microsoft']),
  row(166, 'L3', 'Trees & BST', 'Binary Tree Longest Consecutive Sequence', 'DFS + track streak', ['Amazon', 'Google']),
  row(167, 'L3', 'Trees & BST', 'BST to Greater Tree (In-place)', 'Reverse in-order', ['Amazon', 'Google']),
  row(168, 'L3', 'Trees & BST', 'Recover Binary Search Tree', 'In-order + track prev', ['Amazon', 'Google', 'Microsoft']),
  row(169, 'L3', 'Trees & BST', 'Binary Tree Cameras', 'Post-order + state', ['Google', 'Amazon', 'Meta']),
  row(170, 'L3', 'Trees & BST', 'Delete Node in BST', 'Search + restructure', ['Amazon', 'Google', 'Microsoft']),
  row(171, 'L3', 'Trees & BST', 'Binary Tree to DLL (In-place)', 'In-order + pointers', ['Amazon', 'Microsoft']),
  row(172, 'L3', 'Trees & BST', 'Verify Preorder Sequence in BST', 'Range stack', ['Google', 'Amazon']),
  row(173, 'L3', 'Trees & BST', 'Find Bottom-Left Tree Value', 'BFS (deepest left)', ['Amazon', 'TCS']),
  row(174, 'L3', 'Trees & BST', 'Binary Tree Pruning', 'Post-order DFS', ['Amazon', 'Google']),

  row(175, 'L3', 'Graphs', 'Word Ladder (BFS Shortest Path)', 'BFS + word set', ['Google', 'LinkedIn', 'Amazon', 'Meta']),
  row(176, 'L3', 'Graphs', 'Course Schedule II (Topological Order)', "Kahn's + output order", ['Google', 'LinkedIn', 'Amazon']),
  row(177, 'L3', 'Graphs', 'Alien Dictionary (Topological Sort)', 'Graph + topo sort', ['Google', 'Amazon', 'Meta']),
  row(178, 'L3', 'Graphs', 'Network Delay Time (Dijkstra)', 'Priority queue + graph', ['Amazon', 'Google', 'Microsoft']),
  row(179, 'L3', 'Graphs', 'Number of Provinces (Union-Find)', 'Connected components', ['Google', 'Amazon', 'Meta']),
  row(180, 'L3', 'Graphs', 'Cheapest Flights Within K Stops', 'Modified Bellman-Ford', ['Google', 'Amazon', 'Meta']),
  row(181, 'L3', 'Graphs', 'Swim in Rising Water', 'Binary search + BFS', ['Google', 'Amazon']),
  row(182, 'L3', 'Graphs', 'Shortest Path in Binary Matrix', 'BFS on grid', ['Amazon', 'Google', 'Meta']),

  row(183, 'L3', 'Dynamic Programming', 'Regular Expression Matching (Full)', '2D DP', ['Google', 'Amazon', 'Microsoft']),
  row(184, 'L3', 'Dynamic Programming', 'Burst Balloons (Interval DP)', '2D DP + memo', ['Google', 'Amazon']),
  row(185, 'L3', 'Dynamic Programming', 'Maximum Profit in Job Scheduling', 'Sort + DP + BS', ['Google', 'Amazon', 'Meta']),
  row(186, 'L3', 'Dynamic Programming', 'Partition to K Equal Sum Subsets', 'Backtracking + DP', ['Amazon', 'Google']),
  row(187, 'L3', 'Dynamic Programming', 'Russian Doll Envelopes (2D LIS)', 'Sort + LIS', ['Amazon', 'Google', 'Meta']),
  row(188, 'L3', 'Dynamic Programming', 'Best Time to Buy/Sell Stock with Fee', 'State DP', ['Amazon', 'Google']),
  row(189, 'L3', 'Dynamic Programming', 'Decode Ways', '1D DP', ['Google', 'Amazon', 'Microsoft']),
  row(190, 'L3', 'Dynamic Programming', 'Word Break II (All Splits)', 'DP + backtracking', ['Amazon', 'Google', 'Apple']),

  row(191, 'L3', 'Binary Search', 'Search a 2D Matrix II (Staircase)', 'Staircase / binary', ['Amazon', 'Google', 'Microsoft']),
  row(192, 'L3', 'Binary Search', 'Find Min in Rotated Sorted Array II', 'Modified binary', ['Amazon', 'Google']),
  row(193, 'L3', 'Binary Search', 'H-Index II', 'Binary search', ['Google', 'Amazon']),
  row(194, 'L3', 'Binary Search', 'Capacity to Ship Packages Within D Days', 'Binary search on answer', ['Amazon', 'Google', 'Meta']),

  row(195, 'L3', 'Hashing', 'Random Pick with Weight', 'Prefix sum + BS', ['Meta', 'Amazon', 'Google']),
  row(196, 'L3', 'Hashing', 'Design URL Shortener (Base62)', 'Hash + encoding', ['Amazon', 'Google']),
  row(197, 'L3', 'Hashing', 'Find Duplicate File in System', 'Hash map + DFS', ['Amazon', 'Google']),

  row(198, 'L3', 'Greedy', 'Partition Labels (Max Chunks)', 'Greedy + last occurrence', ['Amazon', 'Google', 'Meta']),
  row(199, 'L3', 'Greedy', 'Non-decreasing Array', 'Greedy check', ['Amazon', 'Google']),
  row(200, 'L3', 'Greedy', 'Maximal Rectangle', 'Monotonic stack + DP', ['Adobe', 'Amazon', 'Google']),
  row(201, 'L3', 'Greedy', 'Jump Game II (Min Jumps)', 'Greedy BFS-like', ['Amazon', 'Google', 'Meta']),

  row(202, 'L3', 'Backtracking', 'N-Queens', 'Backtracking + pruning', ['Amazon', 'Google', 'Microsoft', 'Airbnb']),
  row(203, 'L3', 'Backtracking', 'Sudoku Solver', 'Backtracking + constraint check', ['Amazon', 'Google', 'Microsoft']),
  row(204, 'L3', 'Backtracking', 'Letter Combinations of Phone Number', 'Backtracking', ['Amazon', 'Google', 'Apple']),
  row(205, 'L3', 'Backtracking', 'Permutations II (With Duplicates)', 'Backtracking + sort + skip', ['Amazon', 'Google']),

  row(206, 'L3', 'Bit Manipulation', 'Counting Bits (0 to n)', 'DP / bit trick', ['Apple', 'Amazon', 'Google']),
  row(207, 'L3', 'Bit Manipulation', 'Reverse Bits', 'Bit manipulation', ['Apple', 'Microsoft', 'Amazon']),

  row(208, 'L3', 'Design', 'Design Twitter (Feed, Follow, Post)', 'Hash + heap + linked list', ['Amazon', 'Google', 'Meta']),
  row(209, 'L3', 'Design', 'Design In-Memory File System', 'Trie + hash', ['Amazon', 'Google']),
  row(210, 'L3', 'Design', 'Implement Magic Dictionary', 'Trie + DFS', ['Amazon', 'Google']),

  row(211, 'L3', 'Math / Others', 'Super Pow (a^b mod 1337)', 'Fast exponentiation', ['Amazon', 'Google']),
  row(212, 'L3', 'Math / Others', 'Excel Sheet Column Number', 'Bijective base-26', ['TCS', 'Amazon', 'Microsoft']),

  // ================= L4 — HARD (213..258) =================
  row(213, 'L4', 'Arrays', 'Sliding Window Median (Full)', 'Two heaps + lazy deletion', ['Amazon', 'Google', 'Meta']),
  row(214, 'L4', 'Arrays', 'Merge K Sorted Arrays', 'D&C + merge', ['Google', 'Amazon']),
  row(215, 'L4', 'Arrays', 'Smallest Range Covering K Lists', 'Heap + tracking max', ['Google', 'Amazon', 'Meta']),
  row(216, 'L4', 'Arrays', 'Maximum Score from Removing Subarrays', 'Interval DP', ['Google', 'Amazon']),
  row(217, 'L4', 'Arrays', 'Ways to Reach Grid Corner', 'Math + DP', ['Google', 'Amazon']),
  row(218, 'L4', 'Arrays', 'Find All Anagrams in All Substrings', 'Hash + sliding window', ['Google', 'Amazon']),
  row(219, 'L4', 'Arrays', 'K Closest Points to Origin (Quickselect)', 'Quickselect / heap', ['Amazon', 'Meta', 'Google']),
  row(220, 'L4', 'Arrays', 'Max Number of Events Attended', 'Sort + priority queue', ['Google', 'Amazon', 'Meta']),

  row(221, 'L4', 'Strings', 'Word Search II (Trie + DFS)', 'Trie + backtracking', ['Google', 'Amazon', 'Meta']),
  row(222, 'L4', 'Strings', 'Shortest Common Supersequence', '2D DP + backtracking', ['Google', 'Amazon']),
  row(223, 'L4', 'Strings', 'Implement Wildcard Matching (Full)', '2D DP / greedy', ['Google', 'Amazon', 'Microsoft']),
  row(224, 'L4', 'Strings', 'Concatenated Words', 'Trie + DP', ['Google', 'Amazon', 'Apple']),
  row(225, 'L4', 'Strings', 'Minimum Window Substring (O(n))', 'Sliding window', ['Amazon', 'Google', 'Meta']),

  row(226, 'L4', 'Trees & BST', 'Binary Tree Max Path Sum (Negatives)', 'DFS + global tracking', ['Amazon', 'Google', 'Meta']),
  row(227, 'L4', 'Trees & BST', 'Binary Tree to String (Compact)', 'DFS + serialization', ['Amazon', 'Google']),
  row(228, 'L4', 'Trees & BST', 'Reconstruct Itinerary (Eulerian Path)', 'DFS + min-heap', ['Amazon', 'Google', 'Meta']),
  row(229, 'L4', 'Trees & BST', 'Find Duplicate Subtrees', 'DFS + hash', ['Google', 'Amazon', 'Meta']),
  row(230, 'L4', 'Trees & BST', 'Binary Tree Coloring Game', 'DFS + counting', ['Google', 'Amazon']),
  row(231, 'L4', 'Trees & BST', 'Delete and Earn', 'DP + hash', ['Google', 'Amazon', 'Meta']),
  row(232, 'L4', 'Trees & BST', 'Maximum Width of Binary Tree', 'BFS + indexing', ['Amazon', 'Google', 'Meta']),
  row(233, 'L4', 'Trees & BST', 'Longest ZigZag Path in Binary Tree', 'DFS + direction', ['Google', 'Amazon']),

  row(234, 'L4', 'Graphs', 'Word Ladder II (All Shortest Paths)', 'BFS + backtracking', ['Google', 'LinkedIn', 'Amazon']),
  row(235, 'L4', 'Graphs', 'Course Schedule III (Max Courses)', 'Greedy + priority queue', ['Google', 'Amazon', 'Meta']),
  row(236, 'L4', 'Graphs', 'City With Smallest Number of Neighbors', 'Floyd-Warshall', ['Google', 'Amazon']),
  row(237, 'L4', 'Graphs', 'Shortest Path with Obstacles Elimination', 'BFS + state (i, j, k)', ['Google', 'Amazon', 'Meta']),
  row(238, 'L4', 'Graphs', 'Cheapest Flights Within K Stops (Opt)', 'DP on edges', ['Google', 'Amazon', 'Meta']),
  row(239, 'L4', 'Graphs', 'Network Topology (Ring / Tree / Star)', 'Graph analysis', ['Amazon', 'Google', 'Microsoft']),
  row(240, 'L4', 'Graphs', 'Pacific Atlantic Water Flow', 'Multi-source BFS', ['Amazon', 'Google', 'Meta']),
  row(241, 'L4', 'Graphs', 'Optimal Account Balancing', 'Backtracking + pruning', ['Google', 'Amazon']),

  row(242, 'L4', 'Dynamic Programming', 'Break a Palindrome', 'Greedy + DP', ['Google', 'Amazon']),
  row(243, 'L4', 'Dynamic Programming', 'Min Insertion Steps for Palindrome', '2D DP (LCS variant)', ['Google', 'Amazon']),
  row(244, 'L4', 'Dynamic Programming', 'Minimum Cost to Connect Sticks', 'Greedy + heap', ['Google', 'Amazon', 'Meta']),
  row(245, 'L4', 'Dynamic Programming', 'Min Number of Work Sessions', 'Bitmask DP', ['Google', 'Amazon']),
  row(246, 'L4', 'Dynamic Programming', 'Max Events Attended II', 'Sort + DP + BS', ['Google', 'Amazon', 'Meta']),
  row(247, 'L4', 'Dynamic Programming', 'Partition Array for Maximum Sum', '1D DP + optimization', ['Google', 'Amazon']),
  row(248, 'L4', 'Dynamic Programming', 'Longest Chunked Palindrome Decomp', 'Hash + DP', ['Google', 'Amazon']),
  row(249, 'L4', 'Dynamic Programming', 'Max Profit Job Scheduling (SegTree)', 'DP + segment tree', ['Google', 'Amazon', 'Meta']),

  row(250, 'L4', 'Design', 'Design Hit Counter', 'Queue + timestamp', ['Amazon', 'Google', 'Meta']),
  row(251, 'L4', 'Design', 'Design Browser History', 'Doubly linked list / stack', ['Amazon', 'Google', 'Microsoft']),
  row(252, 'L4', 'Design', 'Design Autocomplete System', 'Trie + ranking', ['Amazon', 'Google', 'Twitter']),
  row(253, 'L4', 'Design', 'Design Excel Sum Formula', '2D BIT / dependency graph', ['Google', 'Amazon']),
  row(254, 'L4', 'Design', 'Search Autocomplete Top-K', 'Trie + heap + freq', ['Amazon', 'Google', 'Twitter', 'Meta']),

  row(255, 'L4', 'Bit Manipulation', 'Maximum XOR of Two Numbers (Trie)', 'Binary trie', ['Google', 'Amazon', 'Apple']),
  row(256, 'L4', 'Bit Manipulation', 'Find Duplicate Number (O(1) Space)', 'Cycle detection', ['Apple', 'Amazon', 'Google']),

  row(257, 'L4', 'Math / Others', 'Super Egg Drop', '2D DP + binary search', ['Google', 'Amazon', 'Meta']),
  row(258, 'L4', 'Math / Others', 'Kth Smallest in Sorted Matrix', 'Binary search + count', ['Amazon', 'Google', 'Meta']),
  ...EXTRA_PROBLEMS_PART1,
  ...EXTRA_PROBLEMS_PART2,
];
