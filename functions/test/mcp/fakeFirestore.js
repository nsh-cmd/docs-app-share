// 시험용 가짜 Firestore — oauth/store.js 가 쓰는 Admin SDK 표면(doc·collection·where·count·runTransaction·batch)만 흉내 낸다.
// 값은 깊은 복사로 넣고 꺼낸다(Date 는 Date 로 보존). 기록 확인용으로 dump() 를 둔다.
'use strict'
const crypto = require('crypto')

const clone = (v) => {
  if (v instanceof Date) return new Date(v.getTime())
  if (Array.isArray(v)) return v.map(clone)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]))
  return v
}
const cmp = (a, b) => {
  const n = (x) => (x instanceof Date ? x.getTime() : x)
  return n(a) < n(b) ? -1 : n(a) > n(b) ? 1 : 0
}
const OPS = {
  '==': (a, b) => cmp(a, b) === 0,
  '<': (a, b) => a !== undefined && cmp(a, b) < 0,
  '<=': (a, b) => a !== undefined && cmp(a, b) <= 0,
  '>': (a, b) => a !== undefined && cmp(a, b) > 0,
  '>=': (a, b) => a !== undefined && cmp(a, b) >= 0
}

const createFakeFirestore = () => {
  const data = new Map() // 'col/id' → object
  let writes = 0

  const snap = (path) => ({
    id: path.split('/').pop(),
    ref: docRef(path),
    exists: data.has(path),
    data: () => (data.has(path) ? clone(data.get(path)) : undefined)
  })
  const docRef = (path) => ({
    path,
    id: path.split('/').pop(),
    get: async () => snap(path),
    set: async (obj) => { writes++; data.set(path, clone(obj)) },
    create: async (obj) => {
      if (data.has(path)) { const e = new Error('ALREADY_EXISTS'); e.code = 6; throw e }
      writes++; data.set(path, clone(obj))
    },
    update: async (obj) => {
      if (!data.has(path)) { const e = new Error('NOT_FOUND'); e.code = 5; throw e }
      writes++; data.set(path, { ...data.get(path), ...clone(obj) })
    },
    delete: async () => { writes++; data.delete(path) }
  })
  const query = (col, filters, max) => ({
    where: (f, op, v) => query(col, [...filters, [f, op, v]], max),
    limit: (n) => query(col, filters, n),
    get: async () => {
      let docs = [...data.keys()].filter(p => p.startsWith(col + '/') && p.split('/').length === 2)
        .filter(p => filters.every(([f, op, v]) => OPS[op](data.get(p)[f], v)))
        .map(snap)
      if (max != null) docs = docs.slice(0, max)
      return { docs, size: docs.length, empty: docs.length === 0 }
    },
    count: () => ({ get: async () => { const r = await query(col, filters, max).get(); return { data: () => ({ count: r.size }) } } })
  })
  const collection = (col) => ({
    ...query(col, [], null),
    doc: (id = crypto.randomBytes(10).toString('hex')) => docRef(`${col}/${id}`)
  })

  // 거래 — 순서대로 실행하는 단순 모형(동시성은 실제 에뮬레이터 시험에서 본다)
  const runTransaction = async (fn) => {
    const pending = []
    const tx = {
      get: async (ref) => ref.get(),
      set: (ref, obj) => { pending.push(() => ref.set(obj)); return tx },
      create: (ref, obj) => { pending.push(() => ref.create(obj)); return tx },
      update: (ref, obj) => { pending.push(() => ref.update(obj)); return tx },
      delete: (ref) => { pending.push(() => ref.delete()); return tx }
    }
    const out = await fn(tx)
    for (const p of pending) await p()
    return out
  }
  const batch = () => {
    const pending = []
    const b = {
      set: (ref, obj) => { pending.push(() => ref.set(obj)); return b },
      update: (ref, obj) => { pending.push(() => ref.update(obj)); return b },
      delete: (ref) => { pending.push(() => ref.delete()); return b },
      commit: async () => { for (const p of pending) await p() }
    }
    return b
  }

  return {
    doc: docRef,
    collection,
    runTransaction,
    batch,
    /** 컬렉션 하나의 기록 전부 — [{id, ...값}] */
    dump: (col) => [...data.keys()].filter(p => p.startsWith(col + '/')).map(p => ({ id: p.split('/').pop(), ...clone(data.get(p)) })),
    writeCount: () => writes
  }
}

module.exports = { createFakeFirestore }
