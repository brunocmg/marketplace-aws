import { useState, type FormEvent } from "react";
import { CATEGORIES, createProduct, uploadImage, type Category } from "./api";

const MAX_PHOTO_SIZE = 2 * 1024 * 1024; // same 2 MB rule the presigned POST enforces

// The seller "counter": creates the product and then sends its photo
export default function SellerForm() {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState<Category>("other");
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");

    // "29,90" or "29.90" → 2990 cents
    const priceCents = Math.round(Number(price.replace(",", ".")) * 100);
    if (!Number.isFinite(priceCents) || priceCents <= 0) {
      setError("Enter a valid price, e.g. 29,90");
      return;
    }
    // Checked here only to warn early: the real barrier is S3 itself
    if (photo && photo.size > MAX_PHOTO_SIZE) {
      setError("The photo must be up to 2 MB");
      return;
    }

    setSaving(true);
    try {
      // 1. Creates the product (the API gives back its productId)
      const product = await createProduct({ name, description, priceCents, category });

      // 2 and 3. Gets the "locker code" and sends the photo straight to S3
      if (photo) {
        try {
          await uploadImage(product.productId, photo);
        } catch (err) {
          setError(`Product created, but the photo failed: ${err instanceof Error ? err.message : err}`);
          return;
        }
      }

      setMessage(`"${product.name}" is now in the showcase!`);
      setName("");
      setDescription("");
      setPrice("");
      setPhoto(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2>New product</h2>
      <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={100} required />
      <textarea placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
      <input placeholder="Price (e.g. 29,90)" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
      <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <label>
        Photo (JPEG, PNG or WebP, up to 2 MB)
        <input
          key={photo ? "with-photo" : "no-photo"}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
      </label>
      <button type="submit" disabled={saving}>
        {saving ? "Saving…" : "Create product"}
      </button>
      {message && <p className="success">{message}</p>}
      {error && <p className="error">{error}</p>}
    </form>
  );
}
