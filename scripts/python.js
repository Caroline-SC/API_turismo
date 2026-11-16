import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const raiz = fileURLToPath(new URL('../', import.meta.url));
export function pythonBin() {
  const virtual = path.join(raiz, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  return process.env.PYTHON_BIN || (existsSync(virtual) ? virtual : 'python');
}
export function executarPython(script, args = [], input, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin(), [path.join(raiz, 'ml', script), ...args], { cwd: raiz, windowsHide: true, shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '', error = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Python excedeu o limite de execução.')); }, timeout);
    child.stdout.on('data', chunk => { output += chunk; if (output.length > 1024 * 1024) { child.kill(); reject(new Error('Resposta Python excedeu o limite.')); } });
    child.stderr.on('data', chunk => { error = (error + chunk).slice(-4000); });
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(error || `Python encerrou com código ${code}.`)); });
    child.stdin.on('error', () => {});
    child.stdin.end(input ? JSON.stringify(input) : '');
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const scripts = { train: 'train.py', test: 'test_model.py' };
  try {
    const script = scripts[process.argv[2]];
    if (!script) throw new Error('Use train ou test.');
    process.stdout.write(await executarPython(script, process.argv.slice(3), null, 120000));
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
