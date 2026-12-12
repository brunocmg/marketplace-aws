import { useEffect, useState, type FormEvent } from "react";
import {
  confirmSignUp,
  fetchAuthSession,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";
import Showcase from "./Showcase";
import SellerForm from "./SellerForm";
import Cart from "./Cart";
import Orders from "./Orders";

type Screen = "showcase" | "sell" | "cart" | "orders" | "signIn" | "signUp" | "confirm";
type Role = "customer" | "seller";

export default function App() {
  // The showcase is the home page: it opens without login
  const [screen, setScreen] = useState<Screen>("showcase");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("customer");
  const [code, setCode] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [userId, setUserId] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const [error, setError] = useState("");

  const isSeller = groups.includes("seller");
  const isCustomer = groups.includes("customer");

  // Reads the ID token (the JWT): who the user is (sub, e-mail) and the groups Cognito put inside it
  async function loadSession() {
    const { tokens } = await fetchAuthSession();
    if (!tokens?.idToken) return false;
    const payload = tokens.idToken.payload;
    setEmail(String(payload.email));
    setUserId(String(payload.sub)); // the same id the API uses as sellerId
    setGroups((payload["cognito:groups"] as string[] | undefined) ?? []);
    setSignedIn(true);
    return true;
  }

  // If a session is already saved in the browser, the user is still signed in
  useEffect(() => {
    loadSession().catch(() => {});
  }, []);

  function go(next: Screen) {
    setError("");
    setScreen(next);
  }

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
      setScreen("showcase");
    });

  async function handleSignOut() {
    await signOut();
    setSignedIn(false);
    setUserId("");
    setGroups([]);
    go("showcase");
  }

  return (
    <>
      <header>
        <h1>Serverless Marketplace</h1>
        <nav>
          <button type="button" onClick={() => go("showcase")}>
            Showcase
          </button>
          {isSeller && (
            <button type="button" onClick={() => go("sell")}>
              Sell
            </button>
          )}
          {isCustomer && (
            <>
              <button type="button" onClick={() => go("cart")}>
                Cart
              </button>
              <button type="button" onClick={() => go("orders")}>
                My orders
              </button>
            </>
          )}
          {signedIn ? (
            <>
              <span className="who">
                {email} ({groups.join(", ") || "no group"})
              </span>
              <button type="button" onClick={handleSignOut}>
                Sign out
              </button>
            </>
          ) : (
            <button type="button" onClick={() => go("signIn")}>
              Sign in
            </button>
          )}
        </nav>
      </header>

      <main>
        {screen === "showcase" && (
          <Showcase
            mySellerId={isSeller ? userId : undefined}
            canBuy={isCustomer}
            signedIn={signedIn}
            onSignIn={() => go("signIn")}
            onOpenCart={() => go("cart")}
          />
        )}

        {screen === "sell" && isSeller && <SellerForm />}

        {screen === "cart" && isCustomer && (
          <Cart onBrowse={() => go("showcase")} onOpenOrders={() => go("orders")} />
        )}

        {screen === "orders" && isCustomer && <Orders />}

        {screen === "signIn" && (
          <form className="narrow" onSubmit={handleSignIn}>
            <h2>Sign in</h2>
            <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="submit">Sign in</button>
            <button type="button" className="link" onClick={() => go("signUp")}>
              No account? Sign up
            </button>
          </form>
        )}

        {screen === "signUp" && (
          <form className="narrow" onSubmit={handleSignUp}>
            <h2>Sign up</h2>
            <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input type="password" placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="customer">I want to buy (customer)</option>
              <option value="seller">I want to sell (seller)</option>
            </select>
            <button type="submit">Create account</button>
            <button type="button" className="link" onClick={() => go("signIn")}>
              Already have an account? Sign in
            </button>
          </form>
        )}

        {screen === "confirm" && (
          <form className="narrow" onSubmit={handleConfirm}>
            <h2>Confirm your e-mail</h2>
            <p>We sent a code to {email}.</p>
            <input placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} required />
            <button type="submit">Confirm</button>
          </form>
        )}

        {error && <p className="error">{error}</p>}
      </main>
    </>
  );
}
