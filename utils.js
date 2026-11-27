export function arraysum(arr) {
  return arr.reduce((a, b) => a + b, 0);
}

// Always returns a non-negative modulo result in [0, m).
export function mod(n, m) {
  return ((n % m) + m) % m;
}

// Returns a new Fisher-Yates shuffled copy without mutating the input array.
export function shuffled(arr) {
  const copy = Array.from(arr);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
