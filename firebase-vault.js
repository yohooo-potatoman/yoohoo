import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { get, getDatabase, ref, runTransaction, set } from 'firebase/database';

const firebaseConfig = {
  apiKey: 'AIzaSyBQoCkJPESLciZ2k9joqbMJqb04SRr7S58',
  authDomain: 'yohooo-10424.firebaseapp.com',
  databaseURL: 'https://yohooo-10424-default-rtdb.firebaseio.com',
  projectId: 'yohooo-10424',
  storageBucket: 'yohooo-10424.firebasestorage.app',
  messagingSenderId: '1069675568854',
  appId: '1:1069675568854:web:8c69fe627cb648b97b7377',
};

const ADMIN_UID = 'wjsfADpmZKWg0X5WSCC3bpArxp63';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const database = getDatabase(app);
let resolveAuthReady;
const authReady = new Promise(resolve => {
  resolveAuthReady = resolve;
});

function isAdmin() {
  return auth.currentUser?.uid === ADMIN_UID;
}

function getUnlockTimestamp(date) {
  const match = String(date).match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  if (!match) throw new Error('Letter has an invalid unlock date.');

  const months = {
    January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
    July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
  };
  const month = months[match[1]];
  if (month === undefined) throw new Error('Letter has an invalid unlock date.');

  const day = Number(match[2]);
  const year = Number(match[3]);
  const timestamp = Date.UTC(year, month, day) - 8 * 60 * 60 * 1000;
  const parsed = new Date(timestamp + 8 * 60 * 60 * 1000);
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month || parsed.getUTCDate() !== day) {
    throw new Error('Letter has an invalid unlock date.');
  }
  return timestamp;
}

function validateMessageRecord(message, { requireUnlockAt = true } = {}) {
  const invalid = reason => ({ record: null, reason });
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return invalid('Record must be an object.');
  }

  const allowedFields = ['num', 'date', 'label', 'letter', 'unlockAt'];
  const requiredFields = requireUnlockAt
    ? allowedFields
    : ['num', 'date', 'label', 'letter'];
  const fields = Object.keys(message);
  if (
    fields.some(field => !allowedFields.includes(field))
    || requiredFields.some(field => !Object.prototype.hasOwnProperty.call(message, field))
  ) {
    return invalid('Record is missing required fields or contains unexpected fields.');
  }

  if (!Number.isInteger(message.num) || message.num < 1 || message.num > 120) {
    return invalid('Monthsary number must be an integer from 1 to 120.');
  }
  if (typeof message.label !== 'string' || message.label.length < 1 || message.label.length > 100) {
    return invalid('Label must contain 1-100 characters.');
  }
  if (typeof message.letter !== 'string' || message.letter.length < 1 || message.letter.length > 5000) {
    return invalid('Letter must contain 1-5000 characters.');
  }
  if (typeof message.date !== 'string') {
    return invalid('Date must be a valid calendar date.');
  }

  let unlockAt;
  try {
    unlockAt = getUnlockTimestamp(message.date);
  } catch (error) {
    if (error instanceof Error && error.message === 'Letter has an invalid unlock date.') {
      return invalid('Date must be a valid calendar date.');
    }
    throw error;
  }
  if (!Number.isFinite(unlockAt) || unlockAt <= 0) {
    return invalid('Date produces an invalid unlock timestamp.');
  }

  if (Object.prototype.hasOwnProperty.call(message, 'unlockAt')) {
    if (!Number.isFinite(message.unlockAt) || message.unlockAt <= 0) {
      return invalid('Unlock timestamp must be a positive number.');
    }
    if (message.unlockAt !== unlockAt) {
      return invalid('Unlock timestamp does not match the date.');
    }
  }

  return {
    record: {
      num: message.num,
      label: message.label,
      date: message.date,
      letter: message.letter,
      unlockAt,
    },
    reason: null,
  };
}

function getLatestUnlockedNumber() {
  const manilaNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const monthsSinceStart = (manilaNow.getUTCFullYear() - 2026) * 12
    + manilaNow.getUTCMonth() - 5;
  const latest = monthsSinceStart + (manilaNow.getUTCDate() >= 14 ? 1 : 0);
  return Math.min(Math.max(latest, 0), 120);
}

async function readMessageEntries(maxNumber, includeLegacyArray = false) {
  const entries = [];
  const firstKey = includeLegacyArray ? 0 : 1;
  for (let start = firstKey; start <= maxNumber; start += 20) {
    const end = Math.min(start + 19, maxNumber);
    const snapshots = await Promise.all(
      Array.from({ length: end - start + 1 }, (_, index) => {
        const key = start + index;
        return get(ref(database, `monthsaries/${key}`)).then(snapshot => ({ key, snapshot }));
      }),
    );
    snapshots.forEach(({ key, snapshot }) => {
      if (snapshot.exists()) entries.push({ key: String(key), message: snapshot.val() });
    });
  }
  return entries;
}

function preferCanonicalMessages(entries) {
  const messages = new Map();
  entries.forEach(({ key, message }) => {
    const current = messages.get(message.num);
    if (!current || key === String(message.num)) messages.set(message.num, message);
  });
  return Array.from(messages.values()).sort((a, b) => a.num - b.num);
}

async function loadMessageState() {
  const admin = isAdmin();
  const entries = await readMessageEntries(
    admin ? 120 : getLatestUnlockedNumber(),
    admin,
  );
  const validEntries = [];
  const invalidRecords = [];

  entries.forEach(({ key, message }) => {
    const result = validateMessageRecord(message);
    if (result.record) {
      validEntries.push({ key, message: result.record });
    } else if (admin) {
      invalidRecords.push({ key, reason: result.reason });
    }
  });

  return {
    messages: preferCanonicalMessages(validEntries),
    invalidRecords: admin ? invalidRecords : [],
  };
}

window.firebaseVault = {
  getCurrentUser: () => auth.currentUser,
  isAdmin: () => isAdmin(),
  validateMessage: message => validateMessageRecord(message, { requireUnlockAt: false }),
  whenAuthReady: () => authReady,
  signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
  signOut: () => signOut(auth),
  loadMessageState: () => loadMessageState(),
  async loadMessages() {
    return (await loadMessageState()).messages;
  },
  async saveMessages(messages) {
    if (!isAdmin()) {
      throw new Error('Unauthorized: Admin access required.');
    }

    if (!Array.isArray(messages)) {
      throw new Error('Invalid monthsary data.');
    }

    const prepared = messages.map(message => {
      const result = validateMessageRecord(message, { requireUnlockAt: false });
      if (!result.record) throw new Error(result.reason);
      return result.record;
    });
    const desiredNumbers = new Set(prepared.map(message => message.num));
    if (desiredNumbers.size !== prepared.length) {
      throw new Error('Duplicate monthsary numbers are not allowed.');
    }

    const existingSnapshots = await Promise.all(
      prepared.map(message => get(ref(database, `monthsaries/${message.num}`))),
    );
    existingSnapshots.forEach((snapshot, index) => {
      if (!snapshot.exists()) return;

      const result = validateMessageRecord(snapshot.val());
      if (!result.record || result.record.num !== prepared[index].num) {
        throw new Error(
          `Cannot overwrite an invalid or conflicting record at monthsaries/${prepared[index].num}.`,
        );
      }
    });

    await Promise.all(
      prepared.map(message =>
        set(ref(database, `monthsaries/${message.num}`), message)
      ),
    );
  },
  async deleteMessage(num) {
    if (!isAdmin()) {
      throw new Error('Unauthorized: Admin access required.');
    }

    if (!Number.isInteger(num) || num < 1 || num > 120) {
      throw new Error('Invalid monthsary number.');
    }

    const entries = await readMessageEntries(120, true);
    const validLegacyEntries = entries.filter(({ key, message }) => {
      if (key === String(num)) return false;
      const result = validateMessageRecord(message);
      return result.record?.num === num;
    });

    const transactionPaths = [
      ...validLegacyEntries.map(({ key }) => `monthsaries/${key}`),
      `monthsaries/${num}`,
    ];
    const transactionOutcomes = await Promise.allSettled(
      transactionPaths.map(path =>
        runTransaction(ref(database, path), current => {
          if (current === null) return null;

          const result = validateMessageRecord(current);
          return result.record?.num === num ? null : undefined;
        }),
      ),
    );

    const failures = transactionOutcomes.flatMap((outcome, index) => {
      const path = transactionPaths[index];
      if (outcome.status === 'rejected') {
        const reason = outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason);
        return [`${path} (${reason})`];
      }
      return outcome.value.committed === true
        ? []
        : [`${path} (transaction did not commit)`];
    });

    if (failures.length) {
      throw new Error(
        `Failed to delete record(s) at ${failures.join(', ')}. Partial deletion may have occurred; retry the operation to remove remaining valid records.`,
      );
    }
  },
};

onAuthStateChanged(auth, user => {
  window.dispatchEvent(new CustomEvent('firebase-vault-auth', {
    detail: { email: user?.email || null },
  }));
  resolveAuthReady();
});
