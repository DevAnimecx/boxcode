export interface PredictiveWarning {
  id: string;
  line: number;
  patternId: string;
  category: 'Memory' | 'Logic' | 'Type' | 'Runtime' | 'Resource' | 'Syntax' | 'Platform';
  title: string;
  explanation: string;
  suggestedFix: string;
  confidence: number;
}

export interface ErrorExplanation {
  patternId: string;
  category: string;
  title: string;
  line: number | null;
  plainEnglish: string;
  hint: string;
  suggestedBreakpointLine: number | null;
  inferenceMs: number;
}

export interface CrashAnalysis {
  whatHappened: string;
  whereLine: number;
  whereCode: string;
  why: string;
  suggestedFix: string;
}

export interface BreakpointSuggestion {
  line: number;
  reason: string;
  detail: string;
}

export interface OutputPrediction {
  predictedStdout: string;
  confidence: number;
  note: string;
}

export const SMART_DEBUG_PATTERNS = [
  'USE_AFTER_FREE',
  'BUFFER_OVERFLOW',
  'NULL_DEREF',
  'DOUBLE_FREE',
  'UNINIT_READ',
  'DANGLING_PTR',
  'STACK_OVERFLOW',
  'MEMORY_LEAK',
  'OFF_BY_ONE',
  'INFINITE_LOOP',
  'ASSIGN_IN_COND',
  'WRONG_LOOP_BOUND',
  'MISSING_BREAK_SWITCH',
  'FLOAT_EQUALITY',
  'INTEGER_DIVISION',
  'DEAD_CODE',
  'INT_OVERFLOW',
  'IMPLICIT_LOSS',
  'SIGN_MISMATCH',
  'TYPE_MISMATCH_CALL',
  'FORMAT_SPECIFIER',
  'INDEX_ERROR',
  'KEY_ERROR',
  'TYPE_ERROR',
  'NAME_ERROR',
  'RECURSION_ERROR',
  'UNBOUND_LOCAL',
  'ZERO_DIVISION',
  'NULL_POINTER_JAVA',
  'MUTABLE_DEFAULT_ARG',
  'ASYNC_UNHANDLED',
  'DATA_RACE',
  'DEADLOCK',
  'LOCK_RELEASE_NULL',
  'UNCLOSED_FILE',
  'CONNECTION_LEAK',
  'UNFREED_ALLOC',
  'MISSING_SEMICOLON',
  'UNMATCHED_BRACKET',
  'BAD_INDENTATION',
  'MISSING_RETURN',
  'UNDECLARED_IDENT',
  'UNTERMINATED_STRING',
  'CSS_SPECIFICITY',
  'SQL_MISSING_TABLE',
  'BASH_UNQUOTED_VAR',
  'ENCODING_MISMATCH',
] as const;

export function detectRuntimeCapabilities(): {
  backend: 'WebGPU' | 'WebGL' | 'WASM';
  label: string;
} {
  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    return { backend: 'WebGPU', label: 'WebGPU (GPU)' };
  }
  if (typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      if (c.getContext('webgl2') || c.getContext('webgl')) {
        return { backend: 'WebGL', label: 'WebGL + WASM' };
      }
    } catch {
      // ignore
    }
  }
  return { backend: 'WASM', label: 'WASM (CPU)' };
}

// ============================================================================
// 1. PREDICTIVE DEBUGGING (Pre-run scan < 20ms)
// ============================================================================
export function runPredictiveAnalysis(code: string, language: string): PredictiveWarning[] {
  const warnings: PredictiveWarning[] = [];
  if (!code.trim()) return warnings;
  const lines = code.split('\n');
  const lang = language.toLowerCase();

  // Track fixed-size C/C++/Java arrays
  const arraySizes = new Map<string, number>();
  const freedVars = new Map<string, number>();
  const nullOrUninitPtrs = new Map<string, { line: number; isNull: boolean }>();
  const mallocVars = new Map<string, number>();

  for (let i = 0; i < lines.length; i++) {
    const ln = i + 1;
    const raw = lines[i];
    const t = raw.trim();
    if (!t || t.startsWith('//') || t.startsWith('#') && !t.startsWith('#include')) {
      if (lang !== 'python' && lang !== 'bash') continue;
    }

    // Detect array declaration: int arr[5]
    const arrDecl = t.match(/\b(?:int|long|float|double|char)\s+([A-Za-z_]\w*)\s*\[\s*(\d+)\s*\]/);
    if (arrDecl) {
      arraySizes.set(arrDecl[1], Number(arrDecl[2]));
    }

    // Detect null / uninitialized pointer in C/C++
    if (lang === 'c' || lang === 'cpp') {
      const ptrNull = t.match(/\b(?:int|char|double|float|void)\s*\*\s*([A-Za-z_]\w*)\s*=\s*(?:NULL|nullptr|0)\s*;/);
      if (ptrNull) {
        nullOrUninitPtrs.set(ptrNull[1], { line: ln, isNull: true });
      }
      const ptrUninit = t.match(/^(?:int|char|double|float)\s*\*\s*([A-Za-z_]\w*)\s*;/);
      if (ptrUninit) {
        nullOrUninitPtrs.set(ptrUninit[1], { line: ln, isNull: false });
      }
      const mallocAssign = t.match(/\b([A-Za-z_]\w*)\s*=\s*(?:\([^)]*\)\s*)?(?:malloc|calloc)\s*\(/);
      if (mallocAssign) {
        mallocVars.set(mallocAssign[1], ln);
        nullOrUninitPtrs.delete(mallocAssign[1]);
      }
      const freeCall = t.match(/\bfree\s*\(\s*([A-Za-z_]\w*)\s*\)/);
      if (freeCall) {
        const v = freeCall[1];
        if (freedVars.has(v)) {
          warnings.push({
            id: `w_df_${ln}`,
            line: ln,
            patternId: 'DOUBLE_FREE',
            category: 'Memory',
            title: `Possible double-free of '${v}'`,
            explanation: `'${v}' was already freed on line ${freedVars.get(v)}. Freeing the same pointer twice corrupts the heap.`,
            suggestedFix: `Set ${v} = NULL; after the first free().`,
            confidence: 0.92,
          });
        } else {
          freedVars.set(v, ln);
        }
        mallocVars.delete(v);
      }

      // Pointer dereference check (*ptr)
      for (const [ptrName, info] of nullOrUninitPtrs.entries()) {
        if (ln > info.line && new RegExp(`\\*\\s*${ptrName}\\b|\\b${ptrName}\\s*\\[`).test(t)) {
          warnings.push({
            id: `w_null_${ln}_${ptrName}`,
            line: ln,
            patternId: info.isNull ? 'NULL_DEREF' : 'UNINIT_READ',
            category: 'Memory',
            title: info.isNull ? `Null pointer dereference on '${ptrName}'` : `Uninitialized pointer '${ptrName}'`,
            explanation: info.isNull
              ? `'${ptrName}' was set to NULL on line ${info.line} and dereferenced here without allocation.`
              : `'${ptrName}' was declared on line ${info.line} without being assigned a valid address.`,
            suggestedFix: `Allocate memory (${ptrName} = malloc(sizeof(int));) or check if (${ptrName} != NULL).`,
            confidence: 0.9,
          });
        }
      }

      // Use-after-free check
      for (const [fv, fln] of freedVars.entries()) {
        if (ln > fln && !t.includes(`free(`) && new RegExp(`\\*\\s*${fv}\\b|\\b${fv}\\s*\\[|\\b${fv}\\s*->`).test(t)) {
          warnings.push({
            id: `w_uaf_${ln}_${fv}`,
            line: ln,
            patternId: 'USE_AFTER_FREE',
            category: 'Memory',
            title: `Use-after-free on '${fv}'`,
            explanation: `'${fv}' was freed on line ${fln}, so reading or writing through it here causes undefined behavior.`,
            suggestedFix: `Move this access before free(${fv}) on line ${fln}.`,
            confidence: 0.93,
          });
        }
      }

      // scanf missing &
      const scanfM = t.match(/\bscanf\s*\(\s*"([^"]+)"\s*,\s*([A-Za-z_]\w*)\s*\)/);
      if (scanfM && /%[diuf]/.test(scanfM[1]) && !arraySizes.has(scanfM[2])) {
        warnings.push({
          id: `w_scanf_${ln}`,
          line: ln,
          patternId: 'FORMAT_SPECIFIER',
          category: 'Memory',
          title: `Missing '&' in scanf for '${scanfM[2]}'`,
          explanation: `scanf expects a memory address for '${scanfM[2]}', not its value. Passing '${scanfM[2]}' without '&' usually causes a segmentation fault.`,
          suggestedFix: `Change '${scanfM[2]}' to '&${scanfM[2]}'.`,
          confidence: 0.88,
        });
      }
    }

    // Off-by-one loop bound with fixed array
    const forM = t.match(/for\s*\([^;]*;\s*([A-Za-z_]\w*)\s*<=\s*(\d+|[A-Za-z_]\w*)\s*;/);
    if (forM) {
      const loopVar = forM[1];
      const boundStr = forM[2];
      const windowText = lines.slice(i, Math.min(lines.length, i + 6)).join('\n');
      for (const [arrName, arrLen] of arraySizes.entries()) {
        if (new RegExp(`\\b${arrName}\\s*\\[\\s*${loopVar}\\s*\\]`).test(windowText)) {
          const boundNum = Number(boundStr);
          if (!Number.isNaN(boundNum) && boundNum >= arrLen) {
            warnings.push({
              id: `w_obo_${ln}`,
              line: ln,
              patternId: 'OFF_BY_ONE',
              category: 'Logic',
              title: `Off-by-one / buffer overflow on '${arrName}[${loopVar}]'`,
              explanation: `Loop runs with '${loopVar} <= ${boundStr}', so '${arrName}[${boundStr}]' reads past the ${arrLen}-element array (valid indices: 0..${arrLen - 1}).`,
              suggestedFix: `Change '${loopVar} <= ${boundStr}' to '${loopVar} < ${arrLen}'.`,
              confidence: 0.94,
            });
          }
        }
      }
    }

    // Assignment inside if (...) condition: if (x = 5)
    if (lang !== 'python' && lang !== 'sql' && lang !== 'bash') {
      const assignCond = t.match(/\bif\s*\(\s*([A-Za-z_]\w*)\s*=\s*([^=][^)]*)\)/);
      if (assignCond) {
        warnings.push({
          id: `w_asgn_${ln}`,
          line: ln,
          patternId: 'ASSIGN_IN_COND',
          category: 'Logic',
          title: `Assignment '=' inside if condition`,
          explanation: `'${assignCond[1]} = ${assignCond[2].trim()}' assigns a value instead of comparing. Did you mean '=='?`,
          suggestedFix: `Use '==' for comparison: if (${assignCond[1]} == ${assignCond[2].trim()})`,
          confidence: 0.89,
        });
      }
    }

    // Infinite loop heuristic
    if (/\bwhile\s*\(\s*(?:1|true)\s*\)|^\s*while\s+True\s*:|for\s*\(\s*;\s*;\s*\)/.test(t)) {
      const loopBody = lines.slice(i + 1, Math.min(lines.length, i + 15)).join('\n');
      if (!/\b(?:break|return|exit|sys\.exit)\b/.test(loopBody)) {
        warnings.push({
          id: `w_inf_${ln}`,
          line: ln,
          patternId: 'INFINITE_LOOP',
          category: 'Logic',
          title: `Potential infinite loop`,
          explanation: `This loop condition is always true and has no 'break' or 'return' nearby, so it may time out.`,
          suggestedFix: `Add a termination condition or 'break' statement inside the loop.`,
          confidence: 0.78,
        });
      }
    }

    // Division by literal 0
    if (/\/\s*0(?:\s|;|,|\)|$)/.test(t) && !t.includes('//') && !t.includes('/*')) {
      warnings.push({
        id: `w_div0_${ln}`,
        line: ln,
        patternId: 'ZERO_DIVISION',
        category: 'Runtime',
        title: `Division by zero`,
        explanation: `Dividing by 0 on line ${ln} will trigger a runtime exception or undefined behavior.`,
        suggestedFix: `Ensure the divisor is non-zero before dividing.`,
        confidence: 0.95,
      });
    }

    // Python mutable default argument
    if (lang === 'python' && /def\s+[A-Za-z_]\w*\s*\([^)]*=\s*(?:\[\]|\{\})/.test(t)) {
      warnings.push({
        id: `w_mutdef_${ln}`,
        line: ln,
        patternId: 'MUTABLE_DEFAULT_ARG',
        category: 'Runtime',
        title: `Mutable default argument in Python`,
        explanation: `Using [] or {} as a default parameter shares the same object across all calls to this function.`,
        suggestedFix: `Use '=None' and initialize inside the function: if arg is None: arg = []`,
        confidence: 0.86,
      });
    }
  }

  // Unfreed malloc resource warning
  for (const [v, ln] of mallocVars.entries()) {
    warnings.push({
      id: `w_leak_${ln}_${v}`,
      line: ln,
      patternId: 'MEMORY_LEAK',
      category: 'Resource',
      title: `Memory allocated for '${v}' is never freed`,
      explanation: `'${v}' was allocated via malloc/calloc on line ${ln} without a matching free(${v}).`,
      suggestedFix: `Add free(${v}); before returning from the function.`,
      confidence: 0.82,
    });
  }

  return warnings.slice(0, 8);
}

// ============================================================================
// 2. EXPLAIN THIS ERROR (Slot-filling plain-English classifier < 20ms)
// ============================================================================
export function explainError(
  stderr: string,
  code: string,
  language: string
): ErrorExplanation | null {
  const started = performance.now();
  const err = (stderr || '').trim();
  if (!err) return null;

  const lineM =
    err.match(/(?:line\s+|:)(\d+)(?::\d+)?/i) || err.match(/\.java:(\d+):/);
  const parsedLine = lineM ? Number(lineM[1]) : null;
  const codeLines = code.split('\n');
  const srcLine = parsedLine && codeLines[parsedLine - 1] ? codeLines[parsedLine - 1].trim() : '';

  const finish = (partial: Omit<ErrorExplanation, 'inferenceMs'>): ErrorExplanation => ({
    ...partial,
    inferenceMs: Math.max(2, Math.round(performance.now() - started)),
  });

  // Undeclared identifier (C/C++/JS/Python/Java)
  const undeclC = err.match(/['‘`]([A-Za-z_]\w*)['’`]\s+(?:was not declared in this scope|undeclared)/i);
  if (undeclC) {
    return finish({
      patternId: 'UNDECLARED_IDENT',
      category: 'Syntax',
      title: `Undeclared variable '${undeclC[1]}'`,
      line: parsedLine,
      plainEnglish: `You're using '${undeclC[1]}'${parsedLine ? ` on line ${parsedLine}` : ''}, but it hasn't been declared yet.`,
      hint: `Declare '${undeclC[1]}' with its type before using it (or check for a typo).`,
      suggestedBreakpointLine: parsedLine ? Math.max(1, parsedLine - 1) : null,
    });
  }

  const pyName = err.match(/NameError:\s*name\s*'([^']+)'\s*is not defined/);
  if (pyName) {
    return finish({
      patternId: 'NAME_ERROR',
      category: 'Runtime',
      title: `Undefined name '${pyName[1]}'`,
      line: parsedLine,
      plainEnglish: `Python looked for '${pyName[1]}'${parsedLine ? ` on line ${parsedLine}` : ''}, but no variable or function with that name exists in scope.`,
      hint: `Assign '${pyName[1]} = ...' before using it, or check spelling/capitalization.`,
      suggestedBreakpointLine: parsedLine ? Math.max(1, parsedLine - 1) : null,
    });
  }

  const jsRef = err.match(/ReferenceError:\s*([A-Za-z_$]\w*)\s+is not defined/);
  if (jsRef) {
    return finish({
      patternId: 'NAME_ERROR',
      category: 'Runtime',
      title: `ReferenceError: '${jsRef[1]}' is not defined`,
      line: parsedLine,
      plainEnglish: `'${jsRef[1]}' was referenced${parsedLine ? ` on line ${parsedLine}` : ''} before being declared with let/const/function.`,
      hint: `Declare '${jsRef[1]}' in an outer or earlier scope.`,
      suggestedBreakpointLine: parsedLine ? Math.max(1, parsedLine - 1) : null,
    });
  }

  // Missing semicolon
  if (/expected\s*['‘`;]/i.test(err) || /';'\s*expected/i.test(err)) {
    const targetLn = parsedLine ? Math.max(1, parsedLine - 1) : null;
    return finish({
      patternId: 'MISSING_SEMICOLON',
      category: 'Syntax',
      title: 'Missing semicolon (;)',
      line: parsedLine,
      plainEnglish: `The compiler expected a ';' at the end of a statement${targetLn ? ` around line ${targetLn} or ${parsedLine}` : ''}.`,
      hint: `Check the end of the previous line for a missing ';'.`,
      suggestedBreakpointLine: targetLn,
    });
  }

  // Segmentation fault
  if (/segmentation fault|sigsegv|0x0|null pointer/i.test(err)) {
    return finish({
      patternId: 'NULL_DEREF',
      category: 'Memory',
      title: 'Segmentation Fault (Invalid Memory Access)',
      line: parsedLine,
      plainEnglish: `Your program tried to read or write invalid memory (often a NULL pointer or an out-of-bounds array index).`,
      hint: `Start Debug mode and watch pointer addresses and array indices right before line ${parsedLine || 'the crash'}.`,
      suggestedBreakpointLine: parsedLine ? Math.max(1, parsedLine - 1) : 1,
    });
  }

  // IndexError / ArrayIndexOutOfBoundsException
  if (/IndexError|ArrayIndexOutOfBoundsException|out of bounds/i.test(err)) {
    return finish({
      patternId: 'INDEX_ERROR',
      category: 'Runtime',
      title: 'Array / List Index Out of Range',
      line: parsedLine,
      plainEnglish: `Code on line ${parsedLine || '?'} tried to access an index beyond the last element (remember: an array of size N has indices 0 to N-1).`,
      hint: `Check loop bounds ('<=' vs '<') or verify len(arr) before indexing.`,
      suggestedBreakpointLine: parsedLine,
    });
  }

  // KeyError
  const keyM = err.match(/KeyError:\s*(.+)/);
  if (keyM) {
    return finish({
      patternId: 'KEY_ERROR',
      category: 'Runtime',
      title: `Missing dictionary key ${keyM[1]}`,
      line: parsedLine,
      plainEnglish: `The dictionary does not contain key ${keyM[1]} when accessed${parsedLine ? ` at line ${parsedLine}` : ''}.`,
      hint: `Use dict.get(key, default) or check 'if key in dict:' first.`,
      suggestedBreakpointLine: parsedLine,
    });
  }

  // ZeroDivisionError
  if (/ZeroDivisionError|division by zero|ArithmeticException:\s*\/ by zero/i.test(err)) {
    return finish({
      patternId: 'ZERO_DIVISION',
      category: 'Runtime',
      title: 'Division by Zero',
      line: parsedLine,
      plainEnglish: `The denominator evaluated to 0${parsedLine ? ` on line ${parsedLine}` : ''}, which is mathematically undefined.`,
      hint: `Guard the division with 'if denom != 0:'.`,
      suggestedBreakpointLine: parsedLine,
    });
  }

  // RecursionError / StackOverflow
  if (/RecursionError|Maximum call stack|StackOverflowError/i.test(err)) {
    return finish({
      patternId: 'RECURSION_ERROR',
      category: 'Runtime',
      title: 'Infinite Recursion / Stack Overflow',
      line: parsedLine,
      plainEnglish: `A function kept calling itself without reaching its base case, exhausting the call stack.`,
      hint: `Open Debug → Stack or Visualizer → Recursion Tree to verify why the base case isn't hit.`,
      suggestedBreakpointLine: parsedLine,
    });
  }

  // Python IndentationError
  if (/IndentationError|TabError/i.test(err)) {
    return finish({
      patternId: 'BAD_INDENTATION',
      category: 'Syntax',
      title: 'Python Indentation Mismatch',
      line: parsedLine,
      plainEnglish: `Line ${parsedLine || '?'} has unexpected leading spaces or mixes tabs with spaces.`,
      hint: `Align blocks consistently using 4 spaces per indent level.`,
      suggestedBreakpointLine: null,
    });
  }

  // TypeError
  if (/TypeError/i.test(err)) {
    return finish({
      patternId: 'TYPE_ERROR',
      category: 'Type',
      title: 'Type Mismatch (TypeError)',
      line: parsedLine,
      plainEnglish: `An operation or function on line ${parsedLine || '?'} received a value of the wrong type (for example, adding a string to a number or calling a non-function).`,
      hint: `Inspect variable types in the Debug Variables panel before this line.`,
      suggestedBreakpointLine: parsedLine,
    });
  }

  // Timeout
  if (/timed out/i.test(err)) {
    return finish({
      patternId: 'INFINITE_LOOP',
      category: 'Logic',
      title: 'Execution Timed Out (Infinite Loop or Waiting for Input)',
      line: parsedLine,
      plainEnglish: `The program ran longer than the 5-second limit — usually due to an infinite loop or missing STDIN input.`,
      hint: `Check loop exit conditions or provide input in the STDIN box.`,
      suggestedBreakpointLine: 1,
    });
  }

  // SQL error
  if (language === 'sql' && /no such table|syntax error/i.test(err)) {
    return finish({
      patternId: 'SQL_MISSING_TABLE',
      category: 'Platform',
      title: 'SQL Query Error',
      line: parsedLine,
      plainEnglish: err,
      hint: `Ensure CREATE TABLE runs before SELECT/INSERT, and check column names.`,
      suggestedBreakpointLine: parsedLine,
    });
  }

  return finish({
    patternId: 'TYPE_MISMATCH_CALL',
    category: 'Runtime',
    title: `${language.toUpperCase()} Error`,
    line: parsedLine,
    plainEnglish: srcLine
      ? `Execution failed${parsedLine ? ` at line ${parsedLine}` : ''} on "${srcLine}": ${err.split('\n')[0]}`
      : err.split('\n')[0],
    hint: `Run Debug mode to step up to line ${parsedLine || 1} and inspect live variable values.`,
    suggestedBreakpointLine: parsedLine,
  });
}

// ============================================================================
// 3. POST-CRASH ANALYSIS ("Why Did This Crash?")
// ============================================================================
export function analyzeCrash(
  crash: { line: number; message: string },
  code: string,
  language: string
): CrashAnalysis {
  const lines = code.split('\n');
  const lineText = (lines[crash.line - 1] || '').trim();
  const explained = explainError(crash.message, code, language);

  return {
    whatHappened: explained?.plainEnglish || crash.message,
    whereLine: crash.line,
    whereCode: lineText || `(line ${crash.line})`,
    why: explained?.title || crash.message,
    suggestedFix: explained?.hint || 'Step backwards from the crash to inspect variable states.',
  };
}

// ============================================================================
// 4. SMART BREAKPOINT SUGGESTIONS ("Try Breaking Here")
// ============================================================================
export function suggestBreakpoints(
  code: string,
  language: string,
  warnings: PredictiveWarning[] = []
): BreakpointSuggestion[] {
  const suggestions: BreakpointSuggestion[] = [];
  const usedLines = new Set<number>();

  // 1. Prioritize predictive warnings
  for (const w of warnings) {
    if (!usedLines.has(w.line)) {
      usedLines.add(w.line);
      suggestions.push({
        line: w.line,
        reason: w.title,
        detail: w.explanation,
      });
    }
    if (suggestions.length >= 2) break;
  }

  const lines = code.split('\n');
  const fnNames = new Set<string>();
  for (const l of lines) {
    const pyDef = l.match(/^\s*def\s+([A-Za-z_]\w*)\s*\(/);
    if (pyDef) fnNames.add(pyDef[1]);
    const jsFn = l.match(/^\s*function\s+([A-Za-z_]\w*)\s*\(/);
    if (jsFn) fnNames.add(jsFn[1]);
  }

  // 2. Look for loops and recursive calls
  for (let i = 0; i < lines.length && suggestions.length < 3; i++) {
    const ln = i + 1;
    if (usedLines.has(ln)) continue;
    const t = lines[i].trim();

    if (/^(?:for|while)\b/.test(t)) {
      usedLines.add(ln);
      suggestions.push({
        line: ln,
        reason: 'Loop entry',
        detail: `Watch loop variables change on every iteration (${language.toUpperCase()}).`,
      });
      continue;
    }

    for (const fn of fnNames) {
      if (!t.startsWith(`def ${fn}`) && !t.startsWith(`function ${fn}`) && new RegExp(`\\b${fn}\\s*\\(`).test(t)) {
        usedLines.add(ln);
        suggestions.push({
          line: ln,
          reason: `Call to ${fn}()`,
          detail: `Step Into here to inspect stack frames and recursion.`,
        });
        break;
      }
    }
  }

  return suggestions.slice(0, 3);
}

// ============================================================================
// 5. OUTPUT PREDICTION (Deterministic micro-evaluator for small snippets)
// ============================================================================
export function predictProgramOutput(code: string, language: string): OutputPrediction | null {
  const lang = language.toLowerCase();
  if (!['python', 'js', 'ts'].includes(lang)) return null;
  const lines = code.split('\n');
  if (lines.length > 45) return null;
  // Skip programs with stdin, random, dates, network, or imports
  if (/\b(input\s*\(|scanf|cin\s*>>|Math\.random|random\.|Date\.|fetch\(|import\s+|require\()/i.test(code)) {
    return null;
  }

  if (lang === 'js') {
    try {
      const logs: string[] = [];
      const fakeConsole = {
        log: (...args: unknown[]) => {
          if (logs.length < 40) {
            logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' '));
          }
        },
      };
      const fn = new Function('console', code);
      fn(fakeConsole);
      if (logs.length > 0) {
        return {
          predictedStdout: logs.join('\n'),
          confidence: 88,
          note: '88% confident (deterministic local pre-evaluation)',
        };
      }
    } catch {
      return null;
    }
  }

  // Lightweight Python deterministic print collector for simple assignments + prints
  if (lang === 'python') {
    const env: Record<string, number | string> = {};
    const out: string[] = [];
    for (const raw of lines) {
      const t = raw.trim();
      if (!t || t.startsWith('#')) continue;
      if (/^(?:def|for|while|if|elif|else|class|try|with)\b/.test(t)) {
        return null; // Keep confidence honest — don't guess complex Python control flow
      }
      const assign = t.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
      if (assign) {
        const expr = assign[2];
        if (/^[-+]?\d+(\.\d+)?$/.test(expr)) env[assign[1]] = Number(expr);
        else if (/^["']([^"']*)["']$/.test(expr)) env[assign[1]] = expr.slice(1, -1);
        else if (/^[A-Za-z_0-9\s+\-*/%()]+$/.test(expr)) {
          try {
            const keys = Object.keys(env);
            const vals = keys.map((k) => env[k]);
            const v = new Function(...keys, `return (${expr});`)(...vals);
            if (typeof v === 'number' || typeof v === 'string') env[assign[1]] = v;
          } catch {
            return null;
          }
        }
        continue;
      }
      const pr = t.match(/^print\s*\((.+)\)$/);
      if (pr) {
        const inner = pr[1].trim();
        if (/^["']([^"']*)["']$/.test(inner)) {
          out.push(inner.slice(1, -1));
        } else if (inner in env) {
          out.push(String(env[inner]));
        } else if (/^[A-Za-z_0-9\s+\-*/%()]+$/.test(inner)) {
          try {
            const keys = Object.keys(env);
            const vals = keys.map((k) => env[k]);
            const v = new Function(...keys, `return (${inner});`)(...vals);
            out.push(String(v));
          } catch {
            return null;
          }
        } else {
          return null;
        }
      }
    }
    if (out.length > 0) {
      return {
        predictedStdout: out.join('\n'),
        confidence: 82,
        note: '82% confident (deterministic pre-run evaluation)',
      };
    }
  }

  return null;
}
