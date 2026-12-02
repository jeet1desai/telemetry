// ==============================
//  Structured Console Logger with Error Cause & Stack Origin Formatting
// ==============================

function ts() {
  return new Date().toISOString();
}

export function formatErrorDetails(err) {
  if (!err) return '';
  if (typeof err === 'string') return err;
  const parts = [`${err.name || 'Error'}: ${err.message || 'Unknown error'}`];
  if (err.code) parts.push(`code=${err.code}`);
  if (err.statusCode) parts.push(`status=${err.statusCode}`);
  if (err.cause) {
    const causeMsg = err.cause?.code || err.cause?.message || String(err.cause);
    parts.push(`cause=${causeMsg}`);
  }
  const stackLine = String(err.stack || '')
    .split('\n')
    .slice(1)
    .find((l) => l.includes('src/') || l.includes('src\\'));
  if (stackLine) parts.push(`at=${stackLine.trim().replace(/^at\s+/, '')}`);
  return parts.join(' | ');
}

export function logInfo(tag, msg, meta = null) {
  const extra = meta ? ` ${JSON.stringify(meta)}` : '';
  console.log(`${ts()} [INFO] [${tag}] ${msg}${extra}`);
}

export function logWarn(tag, msg, errOrMeta = null) {
  if (errOrMeta instanceof Error) {
    console.warn(`${ts()} [WARN] [${tag}] ${msg} -> ${formatErrorDetails(errOrMeta)}`);
  } else {
    const extra = errOrMeta ? ` ${JSON.stringify(errOrMeta)}` : '';
    console.warn(`${ts()} [WARN] [${tag}] ${msg}${extra}`);
  }
}

export function logError(tag, msg, errOrMeta = null) {
  if (errOrMeta instanceof Error) {
    console.error(`${ts()} [ERROR] [${tag}] ${msg} -> ${formatErrorDetails(errOrMeta)}`);
  } else {
    const extra = errOrMeta ? ` ${JSON.stringify(errOrMeta)}` : '';
    console.error(`${ts()} [ERROR] [${tag}] ${msg}${extra}`);
  }
}
