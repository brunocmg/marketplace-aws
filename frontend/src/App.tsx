import { useEffect, useState, type FormEvent } from "react";
import {
  confirmSignUp,
  fetchAuthSession,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";

type Screen = "signIn" | "signUp" | "confirm" | "signedIn";
type Role = "customer" | "seller";

export default function App() {
  const [screen, setScreen] = useState<Screen>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("customer");
  const [code, setCode] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const [error, setError] = useState("");

  // Reads the ID token (the JWT) and the groups Cognito put inside it
  async function loadSession() {
    const { tokens } = await fetchAuthSession();
    if (!tokens?.idToken) return false;
    const payload = tokens.idToken.payload;
    setEmail(String(payload.email));
    setGroups((payload["cognito:groups"] as string[] | undefined) ?? []);
    setScreen("signedIn");
    return true;
  }

  // If a session is already saved in the browser, skip the login screen
  useEffect(() => {
    loadSession().catch(() => {});
  }, []);

  // Runs an action and shows its error on the screen, if any
  async function run(e: FormEvent, action: () => Promise<void>) {
    e.preventDefault();
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const handleSignUp = (e: FormEvent) =>
    run(e, async () => {
      await signUp({
        username: email,
        password,
        // custom:role is read by the post-confirmation Lambda to pick the group
        options: { userAttributes: { email, "custom:role": role } },
      });
      setScreen("confirm");
    });

  const handleConfirm = (e: FormEvent) =>
    run(e, async () => {
      await confirmSignUp({ username: email, confirmationCode: code });
      setCode("");
      setScreen("signIn");
    });

  const handleSignIn = (e: FormEvent) =>
    run(e, async () => {
      const { isSignedIn, nextStep } = await signIn({ username: email, password });
      if (!isSignedIn) throw new Error(`Next step required: ${nextStep.signInStep}`);
      setPassword("");
      await loadSession();
    });

  const handleSignOut = (e: FormEvent) =>
    run(e, async () => {
      await signOut();
      setGroups([]);
      setScreen("signIn");
    });

  return (
    <main>
      <h1>Serverless Marketplace</h1>

      {screen === "signIn" && (
        <form onSubmit={handleSignIn}>
          <h2>Sign in</h2>
          <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="submit">Sign in</button>
          <button type="button" className="link" onClick={() => setScreen("signUp")}>
            No account? Sign up
          </button>
        </form>
      )}

      {screen === "signUp" && (
        <form onSubmit={handleSignUp}>
          <h2>Sign up</h2>
          <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="customer">I want to buy (customer)</option>
            <option value="seller">I want to sell (seller)</option>
          </select>
          <button type="submit">Create account</button>
          <button type="button" className="link" onClick={() => setScreen("signIn")}>
            Already have an account? Sign in
          </button>
        </form>
      )}

      {screen === "confirm" && (
        <form onSubmit={handleConfirm}>
          <h2>Confirm your e-mail</h2>
          <p>We sent a code to {email}.</p>
          <input placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} required />
          <button type="submit">Confirm</button>
        </form>
      )}

      {screen === "signedIn" && (
        <form onSubmit={handleSignOut}>
          <h2>Welcome!</h2>
          <p>Signed in as {email}</p>
          <p>Group: {groups.length ? groups.join(", ") : "none"}</p>
          <button type="submit">Sign out</button>
        </form>
      )}

      {error && <p className="error">{error}</p>}
    </main>
  );
}
