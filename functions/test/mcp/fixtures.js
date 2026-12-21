// 커넥터 순수 로직 시험용 고정 자료 — acceptance.md「시험 준비」표와 같은 모양 (이메일은 계정 기호 그대로).
// 시험마다 새 객체를 받도록 함수로 내보낸다 (한 시험이 고친 값이 다른 시험에 새지 않게).
'use strict'

const A = 'a@f1.test'      // 기본 직원
const B = 'b@f1.test'      // 검토자
const B2 = 'b2@f1.test'    // 접수 담당(canReceive)
const C = 'c@f1.test'      // 검토자, d2 결재선
const E = 'e@f1.test'      // 부재 결재자
const G = 'g@f1.test'      // 대결자
const S = 's@f1.test'      // superadmin

const viewers = () => ({
  A: { email: A, role: 'user', canReceive: false },
  B: { email: B, role: 'reviewer' },
  B2: { email: B2, role: 'user', canReceive: true },
  C: { email: C, role: 'reviewer' },
  G: { email: G, role: 'reviewer' },
  S: { email: S, role: 'superadmin' }
})

const users = () => ([
  { email: A, role: 'user', active: true },
  { email: B, role: 'reviewer', active: true },
  { email: C, role: 'reviewer', active: true },
  { email: E, role: 'reviewer', active: true, isAbsent: true, delegateEmail: G, absentUntil: '2026-12-20' },
  { email: G, role: 'reviewer', active: true }
])

const driveAttachment = () => ({
  name: '붙임1.pdf', mimeType: 'application/pdf', size: 12345,
  fileUrl: 'https://drive.google.com/file/d/SECRET-FILE/view',
  fileId: 'SECRET-FILE', folderId: 'SECRET-FOLDER', snapshotFileId: 'SECRET-SNAP',
  uploadedAt: '2026-12-01T00:00:00.000Z', storageVia: 'function'
})

const docs = () => ({
  d1: { id: 'd1', facilityId: 'F1', docType: 'internal', title: 'd1-공문', drafterEmail: A, drafterName: '에이',
    status: '완결', disclosure: '공개', docNoCategory: 'GEN', docNoSeq: 1, docNoYear: 2026, draftNo: '일반-1',
    attachments: [driveAttachment()], attachmentCount: 1, retentionCode: '5', completedAt: '2026-03-02T01:00:00.000Z' },
  d2: { id: 'd2', facilityId: 'F1', docType: 'internal', title: 'd2-비공개공문', drafterEmail: B, drafterName: '비',
    status: '결재중', disclosure: '비공개', docNoCategory: 'GEN', docNoSeq: 2, docNoYear: 2026, draftNo: '일반-2',
    reviewSteps: [{ email: C, name: '씨', isApproved: false }], approverEmails: [C], currentApproverEmail: C,
    reviewRequestedAt: '2026-12-01T00:00:00.000Z', retentionCode: '3' },
  d3: { id: 'd3', facilityId: 'F1', docType: 'internal', title: 'd3-비밀제목', drafterEmail: C, drafterName: '씨',
    status: '작성중', disclosure: '공개', docNoCategory: 'GEN', docNoSeq: 3, docNoYear: 2026, draftNo: '일반-3' },
  d5: { id: 'd5', facilityId: 'F1', docType: 'internal', title: 'd5-공문', drafterEmail: B, drafterName: '비',
    status: '완결', disclosure: '공개', docNoCategory: 'GEN', docNoSeq: 5, docNoYear: 2026, draftNo: '일반-5',
    retentionCode: '1', completedAt: '2026-05-02T01:00:00.000Z' },
  d6: { id: 'd6', facilityId: 'F1', docType: 'internal', title: 'd6-대결공문', drafterEmail: B, drafterName: '비',
    status: '결재중', disclosure: '비공개', docNoCategory: 'GEN', docNoSeq: 6, docNoYear: 2026, draftNo: '일반-6',
    reviewSteps: [{ email: E, name: '이', isApproved: false }, { email: C, name: '씨', isApproved: false }],
    approverEmails: [E, C], currentApproverEmail: E, reviewRequestedAt: '2026-12-01T00:00:00.000Z' },
  d7: { id: 'd7', facilityId: 'F1', docType: 'inbound', title: 'd7-수신', assigneeEmail: A, assigneeName: '에이',
    status: '완료', receiptNo: '접수-7', receiptDate: '2026-04-01T00:00:00.000Z', senderOrg: '구청' },
  d8: { id: 'd8', facilityId: 'F1', docType: 'inbound', title: 'd8-수신', assigneeEmail: B, assigneeName: '비',
    status: '완료', receiptNo: '접수-8', receiptDate: '2026-04-02T00:00:00.000Z', senderOrg: '시청' }
})

module.exports = { A, B, B2, C, E, G, S, viewers, users, docs, driveAttachment }
