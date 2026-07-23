import { useState } from "react";
import { Modal } from "../components/Modal";
import { validatePasswordPolicy } from "../lib/validators";
import { authChangePassword } from "../lib/api";
import { useToast } from "../lib/ToastContext";

interface ChangePasswordDialogProps {
  onCancel: () => void;
  onSuccess: () => void;
}

export function ChangePasswordDialog({ onCancel, onSuccess }: ChangePasswordDialogProps) {
  const { showToast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleConfirm() {
    if (!currentPassword) {
      setError("Inserisci la password attuale");
      return;
    }
    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      setError(policy.error);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Le password non coincidono");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await authChangePassword(currentPassword, newPassword);
      showToast("Password aggiornata con successo", "success");
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore durante il cambio password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      title="Cambia password"
      onClose={onCancel}
      width={400}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Annulla
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm} disabled={loading}>
            {loading ? "Salvataggio..." : "Aggiorna password"}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field-label" htmlFor="current-password">
          Password attuale
        </label>
        <input
          id="current-password"
          type="password"
          autoFocus
          value={currentPassword}
          onChange={(e) => {
            setCurrentPassword(e.target.value);
            setError("");
          }}
        />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="new-password">
          Nuova password
        </label>
        <input
          id="new-password"
          type="password"
          value={newPassword}
          onChange={(e) => {
            setNewPassword(e.target.value);
            setError("");
          }}
        />
        <p className="field-hint">Solo lettere e numeri, minimo 4 caratteri, almeno una lettera e una cifra.</p>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="confirm-password">
          Conferma nuova password
        </label>
        <input
          id="confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            setError("");
          }}
        />
      </div>
      {error && <p className="field-error">{error}</p>}
    </Modal>
  );
}
