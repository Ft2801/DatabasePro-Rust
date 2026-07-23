import { useState, type FormEvent } from "react";
import { authLogin } from "../lib/api";

interface LoginScreenProps {
  onAuthenticated: () => void;
}

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [attempts, setAttempts] = useState(0);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!password) {
      setError("Inserisci la password");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const ok = await authLogin(password);
      if (ok) {
        onAuthenticated();
      } else {
        setAttempts((n) => n + 1);
        setError("Password non corretta");
        setPassword("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore durante l'accesso");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="login-panel">
        <div className="login-mark">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="4" y="10" width="16" height="10" rx="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            <circle cx="12" cy="15" r="1.4" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <h1>Gestione Database</h1>
        <p className="login-subtitle">Accedi al database cifrato per continuare</p>

        <form onSubmit={handleSubmit} className="login-form">
          <label htmlFor="password-input" className="login-label">
            Password
          </label>
          <input
            id="password-input"
            type="password"
            autoFocus
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            placeholder="Inserisci la password"
            className={error ? "input-error" : ""}
            disabled={loading}
          />
          {error && <p className="login-error">{error}</p>}
          {attempts >= 3 && !error && (
            <p className="login-hint">Password predefinita al primo avvio: Admin1</p>
          )}
          <button type="submit" className="btn-primary login-submit" disabled={loading}>
            {loading ? "Verifica in corso..." : "Accedi"}
          </button>
        </form>
      </div>
    </div>
  );
}
