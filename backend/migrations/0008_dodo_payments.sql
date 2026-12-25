-- Persist Dodo Checkout Sessions and payment ownership for international lifetime purchases.
-- This table is additive and references the existing users table.
CREATE TABLE IF NOT EXISTS dodo_payments (
    order_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    checkout_session_id TEXT UNIQUE,
    payment_id TEXT UNIQUE,
    amount INTEGER NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3 AND currency = upper(currency)),
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'refunded', 'failed', 'cancelled')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_dodo_payments_user ON dodo_payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dodo_payments_product ON dodo_payments(product_id, status);
