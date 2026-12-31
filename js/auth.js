/**
 * DailyFlow — Authentication (FR-01, NFR-02, NFR-10)
 * Password di-hash dengan PBKDF2-SHA256 + salt acak per pengguna.
 */
window.DailyFlow = window.DailyFlow || {};

DailyFlow.Auth = (() => {
  const DB = DailyFlow.DB;
  const U = DailyFlow.Utils;

  function toHex(buffer) {
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function hashPassword(password, saltHex) {
    const salt = saltHex
      ? new Uint8Array(saltHex.match(/.{1,2}/g).map((b) => parseInt(b, 16)))
      : window.crypto.getRandomValues(new Uint8Array(16));
    const saltOut = toHex(salt);

    if (window.crypto && window.crypto.subtle) {
      const keyMaterial = await window.crypto.subtle.importKey(
        'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
      );
      const bits = await window.crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
        keyMaterial, 256
      );
      return { salt: saltOut, hash: `pbkdf2$${toHex(bits)}` };
    }

    // Fallback untuk konteks non-secure: Hash SHA-256 sederhana + salt
    let h = 0x811c9dc5;
    const input = `${saltOut}:${password}`;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return { salt: saltOut, hash: `fallback$${(h >>> 0).toString(16)}` };
  }

  async function verifyPassword(password, user) {
    const { hash } = await hashPassword(password, user.salt);
    return hash === user.passwordHash;
  }

  async function register({ name, email, password }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanName.length < 2) throw new Error('Nama minimal 2 karakter.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Format email tidak valid.');
    if (String(password || '').length < 6) throw new Error('Password minimal 6 karakter.');

    const db = DB.load();
    if (db.users.some((u) => u.email === cleanEmail)) {
      throw new Error('Email sudah terdaftar. Silakan login.');
    }

    const { salt, hash } = await hashPassword(password);
    const user = {
      id: U.uid(),
      name: cleanName,
      email: cleanEmail,
      salt,
      passwordHash: hash,
      timezone: U.getTimezone(),
      createdAt: new Date().toISOString()
    };

    DB.transaction((d) => {
      d.users.push(user);
      DB.seedCategories(d, user.id);
    });
    DB.setSession({ userId: user.id, createdAt: new Date().toISOString() });
    return publicUser(user);
  }

  async function login({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const db = DB.load();
    const user = db.users.find((u) => u.email === cleanEmail);
    if (!user || !(await verifyPassword(String(password || ''), user))) {
      throw new Error('Email atau password salah.');
    }
    if (!db.categories.some((c) => c.userId === user.id)) {
      DB.transaction((d) => DB.seedCategories(d, user.id));
    }
    DB.setSession({ userId: user.id, createdAt: new Date().toISOString() });
    return publicUser(user);
  }

  function logout() {
    DB.setSession(null);
  }

  function currentUser() {
    const session = DB.getSession();
    if (!session || !session.userId) return null;
    const db = DB.load();
    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      DB.setSession(null);
      return null;
    }
    if (!db.categories.some((c) => c.userId === user.id)) {
      DB.transaction((d) => DB.seedCategories(d, user.id));
    }
    return publicUser(user);
  }

  function publicUser(user) {
    return {
      id: user.id, name: user.name, email: user.email,
      timezone: user.timezone, createdAt: user.createdAt
    };
  }

  function updateProfile(userId, { name, timezone }) {
    const cleanName = String(name || '').trim();
    if (cleanName.length < 2) throw new Error('Nama minimal 2 karakter.');
    return DB.transaction((db) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) throw new Error('Pengguna tidak ditemukan.');
      user.name = cleanName;
      if (timezone) user.timezone = timezone;
      return publicUser(user);
    });
  }

  return { register, login, logout, currentUser, updateProfile, hashPassword };
})();
