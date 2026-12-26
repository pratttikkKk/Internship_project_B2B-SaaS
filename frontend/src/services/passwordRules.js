// Mirrors the backend rule (backend/src/utils/validators.js passwordProblem) so the
// user sees the problem before submitting. The backend still validates every request.
export function passwordProblem(pw) {
  if (!pw) return "Password is required.";
  if (pw.length < 12) return "Password must be at least 12 characters.";
  if (pw.length > 128) return "Password must be at most 128 characters.";
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  if (classes < 3) return "Password must contain at least 3 of: lowercase, uppercase, digit, symbol.";
  return "";
}
