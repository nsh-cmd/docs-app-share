<template>
  <div class="p-4 md:p-8 pb-20 max-w-4xl mx-auto">
    <header class="mb-6 md:mb-8">
      <h1 class="text-2xl font-bold text-slate-900">{{ isOutboundEntry ? '발송 작성' : '기안 작성' }}</h1>
      <p class="text-sm text-slate-500 mt-1">{{ isOutboundEntry
        ? '외부기관으로 나가는 공문을 작성해 결재로 올립니다. 결재 완결 후 직인을 찍어 발송합니다.'
        : '시설 내부문서(기안문·품의서·보고)를 작성해 결재로 올립니다.' }}</p>
    </header>

    <!-- ── 상태 1: loading (시설 결재선·설정 로드 중) ── -->
    <div v-if="loading" class="space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div v-for="n in 3" :key="n" class="h-20 rounded-xl bg-white border border-slate-100 shadow-sm animate-pulse"></div>
      </div>
      <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 md:p-8 space-y-4">
        <div class="h-4 w-32 bg-slate-100 rounded animate-pulse"></div>
        <div class="h-12 bg-slate-100 rounded-xl animate-pulse"></div>
        <div class="h-12 bg-slate-100 rounded-xl animate-pulse"></div>
        <div class="h-28 bg-slate-100 rounded-xl animate-pulse"></div>
      </div>
      <p class="text-xs text-slate-400 text-center">시설 결재선을 불러오는 중이에요...</p>
    </div>

    <!-- ── 상태 2: error (화면 준비 실패 — 재시도만 가능) ── -->
    <div v-else-if="loadError" class="bg-white rounded-2xl shadow-sm border border-red-100 p-6 md:p-8 text-center">
      <p class="text-3xl mb-3">⚠️</p>
      <p class="text-sm font-semibold text-slate-800">{{ loadError }}</p>
      <button @click="load" class="mt-5 border border-slate-200 text-slate-700 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-semibold hover:bg-slate-50 transition shadow-sm">
        다시 시도
      </button>
    </div>

    <!-- ── 상태 3: empty (시설 결재선 미설정 — 기안 자체가 불가) ── -->
    <div v-else-if="reviewSteps.length === 0" class="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 md:p-8 text-center">
      <p class="text-3xl mb-3">🧭</p>
      <p class="text-sm font-semibold text-slate-800">시설 결재선이 설정되지 않았어요. 관리자에게 문의해 주세요.</p>
      <p class="text-xs text-slate-400 mt-2">결재선이 없으면 상신할 곳이 없어 기안을 시작할 수 없어요.</p>
    </div>

    <!-- ── 상태 4: success ── -->
    <div v-else class="space-y-5">
      <!-- C7: superadmin이 소속 아닌 시설을 보는 중이면 기안 불가 (규칙이 프로필 시설만 허용).
           T033c: 채번할 분류가 없는 시설도 여기서 막는다 (draftBlock) -->
      <div v-if="draftBlock" class="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5">
        <p class="text-sm font-bold text-amber-900">기안할 수 없는 상태예요</p>
        <p class="text-xs text-amber-800 mt-1 leading-relaxed">{{ draftBlock }}</p>
      </div>

      <!-- 상신 완료 -->
      <div v-if="submittedNo" class="bg-white rounded-2xl shadow-sm border border-indigo-100 p-6 text-center">
        <p class="text-3xl mb-3">✅</p>
        <p class="text-sm font-bold text-slate-800">상신되었어요. 기안번호 {{ submittedNo }}</p>
        <p v-if="!selfCompleteNotice" class="text-xs text-slate-400 mt-2">결재자가 확인하면 결재가 진행됩니다.</p>
        <p v-else class="text-[12px] rounded-xl px-3 py-2 mt-3 text-left leading-relaxed"
          :class="selfCompleteNotice.startsWith('결재선') ? 'text-emerald-700 bg-emerald-50 border border-emerald-100' : 'text-amber-700 bg-amber-50 border border-amber-100'">{{ selfCompleteNotice }}</p>
        <!-- 붙임 저장은 됐지만 링크 공유가 안 걸린 경우 — 상신은 정상이므로 안내만 한다 -->
        <p v-if="shareNotice" class="text-[12px] text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mt-3 text-left leading-relaxed">{{ shareNotice }}</p>
        <p v-if="removeNotice" class="text-[12px] text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 mt-3 text-left leading-relaxed">{{ removeNotice }}</p>
        <button @click="resetForNew" class="mt-5 border border-slate-200 text-slate-700 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-semibold hover:bg-slate-50 transition shadow-sm">
          새 기안 작성
        </button>
      </div>

      <template v-else>
        <!-- 자동 보관본 — 몇 초마다 이 브라우저에 저장된 작성 중 내용. 새로고침·브라우저 종료·새 버전 적용에도 살아남는다 -->
        <div v-if="localDraft" class="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-bold text-emerald-900">작성 중이던 내용이 이 브라우저에 남아 있어요</p>
            <p class="text-xs text-emerald-800 mt-0.5">{{ localDraft.title || '(제목 없음)' }} · {{ formatWhen(localDraft.savedAt) }} 자동 보관 · 붙임 파일은 다시 선택해야 해요</p>
          </div>
          <div class="flex gap-2">
            <button @click="applyLocalDraft" class="bg-emerald-600 text-white rounded-xl px-4 py-2 min-h-[44px] text-sm font-semibold hover:bg-emerald-700 transition">이어서 쓰기</button>
            <button @click="discardLocalDraft" class="border border-emerald-200 text-emerald-800 bg-white rounded-xl px-4 py-2 min-h-[44px] text-sm font-semibold hover:bg-emerald-50 transition">지우기</button>
          </div>
        </div>

        <!-- T012: 임시저장 불러오기 (자동 복원하지 않고 물어본다) -->
        <div v-if="showRestore" class="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3.5">
          <p class="text-sm font-bold text-indigo-900">저장해 둔 임시 기안이 {{ restoreCandidates.length }}건 있어요. 불러올까요?</p>
          <div class="mt-3 space-y-2">
            <!-- 항목 전체가 button 이면 삭제 버튼을 안에 못 넣는다(중첩 button 금지) → div + 버튼 2개 -->
            <div v-for="c in restoreCandidates" :key="c.id"
              class="flex items-stretch gap-2 bg-white border border-indigo-100 rounded-xl overflow-hidden">
              <button @click="restore(c)" class="flex-1 text-left px-4 py-2.5 min-h-[44px] hover:bg-indigo-50/60 transition">
                <span class="text-sm font-semibold text-slate-800">{{ c.title || '(제목 없음)' }}</span>
                <span class="block text-[11px] text-slate-400 mt-0.5">
                  {{ formLabelOf(c.docForm) }} · {{ formatWhen(c.updatedAt || c.createdAt) }}
                </span>
              </button>
              <!-- M50 — 안 쓸 초안 지우기. **한 번도 상신되지 않은 순수 초안만**(draftNo 없음).
                   번호를 받은 문서는 지우면 결번이 생기므로 규칙이 거부한다 → 버튼 자체를 숨기고 '취소' 안내 -->
              <button v-if="!c.draftNo" @click="deleteDraft(c)" :disabled="deletingId === c.id"
                class="shrink-0 px-3 min-h-[44px] text-[12px] font-semibold text-red-500 hover:bg-red-50 transition border-l border-indigo-50 disabled:opacity-50">
                {{ deletingId === c.id ? '지우는 중' : '지우기' }}
              </button>
              <span v-else class="shrink-0 px-3 flex items-center text-[11px] text-slate-400 border-l border-indigo-50"
                title="번호를 받은 문서는 지울 수 없어요. 이어서 상신하면 같은 번호로 올라가요. 안 쓰려면 내 문서함에서 열어 '취소'로 표시하세요.">
                {{ c.draftNo }}
              </span>
            </div>
          </div>
          <!-- ER-032 — 번호는 상신을 누르는 순간 문서에 예약된다. 상신이 끊긴 초안도 번호를 갖고 있어 지울 수 없다(결번 방지) -->
          <p v-if="restoreCandidates.some(c => c.draftNo)" class="mt-2 text-[11px] text-indigo-800 leading-relaxed">
            번호가 붙은 초안은 이미 문서번호를 받은 문서라 지울 수 없어요. 이어서 상신하면 <b>같은 번호</b>로 올라가고,
            안 쓰려면 내 문서함에서 열어 <b>'취소'</b>로 표시하세요.
          </p>
          <button @click="showRestore = false" class="mt-3 text-xs font-semibold text-indigo-700 underline min-h-[44px]">
            아니요, 새로 작성할게요
          </button>
        </div>

        <p v-if="restoreError" class="text-xs text-red-500 bg-red-50 border border-red-100 rounded-xl px-4 py-3 leading-relaxed">
          {{ restoreError }}
        </p>

        <!-- 반려된 문서를 이어쓰는 중 — 왜 반려됐는지 알아야 고칠 수 있다 -->
        <div v-if="rejectInfo" class="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5">
          <p class="text-sm font-bold text-red-700">이 문서는 반려되었어요{{ rejectInfo.by ? ` (${rejectInfo.by})` : '' }}</p>
          <p class="text-xs text-red-600 mt-1 leading-relaxed">반려 사유: {{ rejectInfo.reason }}</p>
        </div>

        <!-- 서식 선택 -->
        <section>
          <p class="text-xs font-semibold text-slate-600 mb-2">서식 선택 <span class="text-red-500">*</span></p>
          <!-- R084 — 진입 전용화: 발송 작성에는 외부발송만, 내부 기안에는 내부 3종만 -->
          <FormSelector :model-value="docForm" :disabled="!!draftBlock" :allowed="allowedForms" @update:model-value="selectForm" />
        </section>

        <!-- T033c: 업무 분류 선택 — 문서번호가 분류별 연간 연번이라, 결재선과 함께 문서의 성격을 정하는 값이다 -->
        <!-- 외부발송은 번호가 시설명-연번(R061)이라 분류 선택이 불필요 — 화면에서 뺀다.
             저장은 기본 분류로 조용히 들어간다 (대장·검색 분류 필터 유지, 데이터 모양 불변) -->
        <section v-if="docForm !== DOC_FORM.OFFICIAL">
          <p class="text-xs font-semibold text-slate-600 mb-2">문서 분류 <span class="text-red-500">*</span></p>
          <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-4 md:p-5 space-y-2.5">
            <!-- 복원한 문서는 분류가 이미 정해졌다 — 이름만 보여준다 (아래 안내에 이유) -->
            <p v-if="categoryLocked" class="text-sm font-semibold text-slate-800">{{ selectedCategoryName || selectedCategoryCode }}</p>
            <select v-else :value="selectedCategoryCode" :disabled="!!draftBlock"
              @change="selectCategory($event.target.value)"
              class="w-full border border-slate-200 rounded-xl px-4 py-3 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:bg-slate-50 disabled:text-slate-500">
              <option v-for="c in categoryOptions" :key="c.code" :value="c.code">{{ c.name }}</option>
            </select>

            <!-- R061 — 외부발송은 번호가 분류와 무관하다(시설명-연번). 안내가 서식에 따라 달라야 한다. -->
            <p v-if="docForm === DOC_FORM.OFFICIAL" class="text-xs text-slate-400 leading-relaxed">
              발송번호는 <b>시설명-연번</b>으로 매겨집니다 (예: {{ settingsStore.orgName || '시설명' }}-1). 분류는 대장·검색에서 문서를 찾는 데 쓰입니다.
            </p>
            <p v-else-if="categoryLocked" class="text-xs text-slate-400 leading-relaxed">
              이 문서는 분류가 이미 정해졌어요. 문서번호가 분류별로 매겨지기 때문입니다.
            </p>
            <p v-else class="text-xs text-slate-400 leading-relaxed">
              분류마다 문서번호가 따로 매겨집니다. 예: 서비스지원-6
            </p>
          </div>
        </section>

        <!-- R047: 공개구분 — 공문서 하단에 그대로 찍힌다. 문서마다 정한다 -->
        <section>
          <p class="text-xs font-semibold text-slate-600 mb-2">공개구분 <span class="text-red-500">*</span></p>
          <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-4 md:p-5 space-y-3">
            <div class="flex flex-wrap gap-2">
              <button v-for="t in DISCLOSURE_TYPES" :key="t.value" type="button" :disabled="!!draftBlock"
                @click="disclosure = t.value"
                class="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold border transition disabled:opacity-50"
                :class="disclosure === t.value ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'">
                {{ t.value }}
              </button>
            </div>
            <p class="text-xs text-slate-500 leading-relaxed">{{ selectedDisclosureDesc }}</p>

            <!-- 비공개·부분공개는 왜 그런지 밝혀야 한다 (정보공개법 제9조 제1항) -->
            <div v-if="disclosure !== '공개'" class="border-t border-slate-100 pt-3 space-y-2">
              <p class="text-xs font-semibold text-slate-600">비공개 사유 <span class="text-red-500">*</span>
                <span class="font-normal text-slate-400">— 정보공개법 제9조 제1항</span>
              </p>
              <select v-model="disclosureReason" :disabled="!!draftBlock"
                class="w-full border border-slate-200 rounded-xl px-4 py-3 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:bg-slate-50">
                <option value="">사유를 고르세요</option>
                <option v-for="r in DISCLOSURE_REASONS" :key="r.no" :value="r.no">{{ r.no }}호 · {{ r.label }}</option>
              </select>
              <p v-if="selectedReason" class="text-xs text-slate-500 leading-relaxed bg-slate-50 rounded-xl px-3 py-2">{{ selectedReason.desc }}</p>
              <p v-if="!disclosureReason" class="text-xs text-amber-600">사유를 고르지 않으면 상신할 수 없어요.</p>
            </div>

            <p class="text-xs text-slate-400 leading-relaxed border-t border-slate-100 pt-3">
              공문서 하단에 <span class="font-semibold text-slate-600">{{ disclosurePreview || '—' }}</span> 로 표시됩니다.
            </p>
          </div>
        </section>

        <!-- 보존기간 (v2.1.62) — 분류(내부문서)·외부발송 기본값이 미리 채워지고, 상신 전까지 바꿀 수 있다.
             상신 뒤에는 관리자만 문서 상세에서 바꾼다 (규칙이 막는다) -->
        <section>
          <p class="text-xs font-semibold text-slate-600 mb-2">보존기간 <span class="text-red-500">*</span></p>
          <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-4 md:p-5 space-y-2">
            <RetentionSelect :model-value="retentionCode" :default-code="retentionDefault" :disabled="!!draftBlock"
              @update:model-value="onRetentionPick" />
            <p class="text-xs text-slate-400 leading-relaxed">
              <template v-if="retentionDefault">이 {{ docForm === DOC_FORM.OFFICIAL ? '외부발송' : '분류' }}의 기본값은 <b class="text-slate-600">{{ retentionLabel(retentionDefault) }}</b>이에요.</template>
              <template v-else>시설에 정해진 기본값이 없어요 — 직접 골라 주세요.</template>
              완결된 다음 해 1월 1일부터 셉니다. 상신 뒤에는 관리자만 바꿀 수 있어요.
            </p>
            <p v-if="!retentionCode" class="text-xs text-amber-600">보존기간을 고르지 않으면 상신할 수 없어요.</p>
          </div>
        </section>

        <!-- T014b: 결재선 세트 선택 — 기안자는 세트를 고르기만 하고 단계는 고칠 수 없다 (R028) -->
        <section>
          <p class="text-xs font-semibold text-slate-600 mb-2">결재선 <span class="text-red-500">*</span></p>
          <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-4 md:p-5 space-y-2.5">
            <!-- 세트가 2개 이상일 때만 고를 것이 있다. 1개면 이름만 보여준다 -->
            <select v-if="reviewFlows.length > 1" :value="selectedFlowName"
              :disabled="isRestoredDoc || !!draftBlock" @change="selectFlow($event.target.value)"
              class="w-full border border-slate-200 rounded-xl px-4 py-3 min-h-[44px] text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:bg-slate-50 disabled:text-slate-500">
              <!-- 복원한 문서의 결재선 이름이 지금 세트 목록에 없을 수 있다 (세트가 바뀌었거나 예전 문서) -->
              <option v-if="!reviewFlows.some(f => f.name === selectedFlowName)" :value="selectedFlowName">
                {{ selectedFlowName || '문서에 저장된 결재선' }}
              </option>
              <option v-for="f in reviewFlows" :key="f.name" :value="f.name">{{ f.name }}</option>
            </select>
            <p v-else-if="selectedFlowName" class="text-sm font-semibold text-slate-800">{{ selectedFlowName }}</p>

            <!-- 상신 확인 모달과 같은 값(visibleReviewSteps)을 쓴다 — 자동생략이 반영된 모습 -->
            <p class="text-xs text-slate-500 leading-relaxed">
              <span v-for="(s, i) in visibleReviewSteps" :key="i">
                <span v-if="i > 0"> → </span>{{ i + 1 }} {{ s.label }}<template v-if="s.name">({{ s.name }})</template>
              </span>
            </p>

            <p v-if="isRestoredDoc" class="text-xs text-slate-400 leading-relaxed">
              이 문서는 결재선이 이미 정해졌어요. 반려된 문서는 같은 결재선으로 다시 올라갑니다.
            </p>
            <p v-else-if="reviewFlows.length > 1" class="text-xs text-slate-400 leading-relaxed">
              시설관리자가 만든 결재선 중에서 고릅니다. 단계는 바꿀 수 없어요.
            </p>
          </div>
        </section>

        <!-- 서식별 폼 (T009~T011 담당) -->
        <div class="bg-white rounded-2xl shadow-sm border border-slate-100 p-5 md:p-8">
          <component v-if="currentFormComponent" :is="currentFormComponent" :key="formKey" v-model="form" />
          <div v-else class="space-y-4">
            <p class="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 leading-relaxed">
              「{{ formLabelOf(docForm) }}」 입력 폼은 아직 준비 중이에요. 제목만 먼저 저장할 수 있어요.
            </p>
            <div>
              <label class="text-xs font-semibold text-slate-600 block mb-1">문서 제목 <span class="text-red-500">*</span></label>
              <input v-model="form.title" :disabled="!!draftBlock"
                class="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition disabled:bg-slate-50"
                placeholder="문서 제목을 입력하세요">
            </div>
          </div>
        </div>

        <!-- C3: 부모는 저장됐지만 본문 저장이 실패한 경우 — 재시도 경로를 보여준다 -->
        <div v-if="contentFailed" class="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5">
          <p class="text-sm font-bold text-red-700">본문이 저장되지 않았어요</p>
          <p class="text-xs text-red-600 mt-1 leading-relaxed">
            문서는 만들어졌지만 본문 저장이 실패해 지금은 본문 없는 상태예요. 아래에서 다시 시도해 주세요. (계속 실패하면 관리자에게 알려 주세요)
          </p>
          <button @click="retryContent" :disabled="saving"
            class="mt-3 border border-red-300 text-red-700 bg-white rounded-xl px-4 py-2.5 min-h-[44px] text-sm font-semibold hover:bg-red-50 transition disabled:opacity-50">
            {{ saving ? '저장 중...' : '본문 저장 다시 시도' }}
          </button>
        </div>

        <p v-if="saveError" class="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3 leading-relaxed">
          {{ saveError }}
        </p>
        <p v-else-if="savedAt" class="text-xs text-slate-400 text-right">임시저장됨 · {{ savedAt }}</p>

        <!-- 시각 위계: 상신하기가 유일한 채움 버튼, 우하단 -->
        <div class="flex flex-col md:flex-row md:justify-end gap-3">
          <button @click="saveDraft" :disabled="saving || submitting || !!draftBlock"
            class="border border-slate-200 bg-white text-slate-700 rounded-xl px-5 py-3 min-h-[44px] text-sm font-semibold hover:bg-slate-50 transition shadow-sm disabled:opacity-50 md:order-1">
            {{ saving ? '저장 중...' : '임시저장' }}
          </button>
          <button @click="askSubmit" :disabled="saving || submitting || !!draftBlock"
            class="bg-blue-600 text-white rounded-xl px-6 py-3 min-h-[44px] text-sm font-bold hover:bg-blue-700 transition shadow-md disabled:opacity-50 md:order-2">
            상신하기
          </button>
        </div>
      </template>
    </div>

    <SubmitConfirmModal
      v-if="showConfirm"
      :form-label="formLabelOf(docForm)"
      :title="form.title"
      :review-steps="visibleReviewSteps"
      :submitting="submitting"
      :upload-progress="uploadProgress"
      :upload-percent="uploadPercent"
      :upload-error="uploadError"
      :expected-no="expectedNo"
      :expected-no-fixed="!!existingDraftNo"
      :notice="noApproverLeft ? '이 결재선에는 회원님 위로 결재할 단계가 없습니다. 상신과 동시에 완결 처리됩니다.' : ''"
      :disclosure="disclosurePreview"
      :retention="retentionCode ? retentionLabel(retentionCode) : ''"
      @cancel="showConfirm = false"
      @confirm="submitDraft"
    >
      <!-- 상신 전 미리보기 — 인쇄·드라이브 PDF 와 **같은 A4 쪽 상자**(OfficialDocSheet, 폭 186mm·쪽나눔·공개구분)로 그린다 (2026-10-28).
           전에는 결재 카드(OfficialDocCard)로 줄여 그려 공개구분이 빠졌고 쪽이 보이지 않았다.
           편집기 서식(form)만 — 보고(gdoc) 서식은 본문이 없다. 번호는 상신 때 부여되므로 예정 번호 또는 자리만. -->
      <template v-if="DOC_FORM_BODY[docForm] === 'form'" #preview>
        <OfficialDocSheet :s="previewSheet" />
      </template>
    </SubmitConfirmModal>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, defineAsyncComponent, provide } from 'vue'
import { db } from '../../firebase/config'
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where } from 'firebase/firestore'
import { useAuthStore } from '../../store/auth'
import { useRoute } from 'vue-router'
import { useSettingsStore } from '../../store/settings'
import { getAppLink } from '../../utils/slack'
import { sendNotify, sendPush, mention, pushBody, docLink } from '../../utils/notify'
import { settingsDocRef } from '../../utils/facility'
import { selfCompleteViaFunction } from '../../utils/approval'
import { applyAutoSkip, markDrafterStepApproved, extractReviewerEmails, isAutoSkipped, isDrafterStep, isEffectivelyAbsent, toMillis, stepLabel, approvalIndexOf } from '../../utils/docUtils'
import { DOC_TYPE, DOC_FORM, DOC_FORM_BODY, DOC_FORM_LABEL, INTERNAL_STATUS, requiresSnapshot } from '../../utils/docTypes'
import { sanitizeHtml, isBlankHtml } from '../../utils/sanitizeHtml'
import { DISCLOSURE_TYPES, DISCLOSURE_REASONS, reasonOf, disclosureLabel } from '../../utils/disclosure'
import { peekNextSeq } from '../../utils/draftUtils'
import { reserveDraftNo, CATEGORY_CODE_RE } from '../../utils/draftReserve'
import { uploadViaFunction, deleteViaFunction } from '../../utils/driveUpload'
import { oversizeMessage } from '../../utils/uploadLimit'
// 이 화면의 showConfirm 은 상신 확인 모달용 ref 라 이름이 겹친다 — 다이얼로그는 별칭으로 쓴다
import { useDialog } from '../../composables/useDialog'
import FormSelector from '../../components/forms/FormSelector.vue'
import SubmitConfirmModal from '../../components/forms/SubmitConfirmModal.vue'
import RetentionSelect from '../../components/RetentionSelect.vue'
import { defaultRetentionFor, isRetentionCode, retentionLabel } from '../../utils/retention'
import OfficialDocSheet from '../../components/OfficialDocSheet.vue'
import { buildSheetModel, buildApprovalLine, DOC_SHEET_KEY } from '../../utils/sheetModel'

const SAVE_FAIL_MSG = '기안을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
// 업무 분류 코드는 채번 카운터 ID(counters/{시설}_{코드}_{연도})에 그대로 들어간다.
// 정규식(CATEGORY_CODE_RE)은 draftReserve 한 곳에 둔다 — firestore.rules 와 어긋나면 원인 모를 permission-denied.

const authStore = useAuthStore()
const route = useRoute()
const settingsStore = useSettingsStore()

// 서식별 폼(DraftForm·ProposalForm·ReportForm)은 T009~T011에서 따로 추가된다.
// import.meta.glob 은 "빌드 시점에 실제로 존재하는 파일"만 매핑하므로,
// 아직 없는 파일을 import 해서 빌드가 깨지는 일이 없다.
const formModules = import.meta.glob('../../components/forms/*Form.vue')
const FORM_FILES = {
  [DOC_FORM.DRAFT]: 'DraftForm.vue',
  [DOC_FORM.PROPOSAL]: 'ProposalForm.vue',
  [DOC_FORM.REPORT]: 'ReportForm.vue',
  [DOC_FORM.OFFICIAL]: 'OfficialForm.vue'
}
const formComponents = {}
for (const [key, file] of Object.entries(FORM_FILES)) {
  const loader = formModules[`../../components/forms/${file}`]
  if (loader) formComponents[key] = defineAsyncComponent(loader)
}

const docForm = ref(DOC_FORM.DRAFT)
const form = ref({ title: '' })
const docId = ref('')
const loading = ref(true)
const saving = ref(false)
const submitting = ref(false)
const loadError = ref('')
const saveError = ref('')
const contentFailed = ref(false)
const savedAt = ref('')
const submittedNo = ref('')
const selfCompleteNotice = ref('')   // ER-020 — 기안자 자가 완결 결과 안내
const reviewSteps = ref([])
// T014b — 시설관리자가 만든 내부문서 결재선 세트. 기안자는 고르기만 한다 (R028).
// 비어 있으면 세트를 아직 만들지 않은 시설이므로 기존 단일 결재선(steps)을 그대로 쓴다 (하위호환).
const reviewFlows = ref([])
const selectedFlowName = ref('')
// 복원한 문서는 결재선이 이미 정해져 있다 — 세트를 갈아치우면 '내 단계부터' 반려로 보존된 승인 기록이 사라진다
const isRestoredDoc = ref(false)
const restoreCandidates = ref([])
const restoreError = ref('')
// T033c — 업무 분류. 문서번호가 '{분류이름}-{연번}' 이라 분류를 고르지 않으면 채번 자체가 불가능하다.
// activeCategories 는 코드 유효성을 아직 보지 않은 목록이다(코드 없는 분류만 있는 상황을 구분해 안내하려고 남긴다).
const activeCategories = ref([])
const categoriesLoaded = ref(false)
const flowsLoaded = ref(false)   // 로드 전에는 '결재선 없음'으로 판단하지 않는다 (R043)

// ── 공개구분 (R047) — 문서마다 정한다. 시설 설정값은 기본값으로만 쓴다 ──
const disclosure = ref('공개')
const disclosureReason = ref('')
const selectedDisclosureDesc = computed(() => DISCLOSURE_TYPES.find(t => t.value === disclosure.value)?.desc || '')
const selectedReason = computed(() => reasonOf(disclosureReason.value))
const disclosurePreview = computed(() => disclosureLabel(disclosure.value, disclosureReason.value))
const selectedCategoryCode = ref('')
const selectedCategoryName = ref('')

// ── 보존기간 (v2.1.62) — 시설 기본값(내부문서: 분류마다 · 외부발송: 하나)을 미리 채운다 ──
// 기안자가 직접 고르면(retentionTouched) 분류·서식을 바꿔도 그 값을 지킨다. 고르지 않았으면 기본값을 따라간다.
const retentionCode = ref('')
const retentionTouched = ref(false)
const retentionDefaults = ref(null)   // { categories, outbound, inbound } — load() 가 채운다
const retentionDefault = computed(() => defaultRetentionFor({
  docType: docForm.value === DOC_FORM.OFFICIAL ? DOC_TYPE.OUTBOUND : DOC_TYPE.INTERNAL,
  categoryCode: selectedCategoryCode.value
}, retentionDefaults.value))
watch(retentionDefault, (v) => { if (!retentionTouched.value) retentionCode.value = v })
const onRetentionPick = (v) => {
  retentionCode.value = v
  retentionTouched.value = true
}
// 문서에 이미 붙은 기안번호 — 반려·회수 후 재상신, 또는 번호를 예약한 뒤 상신이 끊긴 문서(ER-032)를 이어쓸 때.
// 상신 중 예약에 성공하면 여기에 채운다. 있으면 재발급하지 않는다.
// (F-5 의 pendingNumbering — 번호를 메모리에만 보관하던 장치 — 는 번호가 문서에 예약되면서 없앴다. 메모리는 창과 함께 사라진다)
const existingDraftNo = ref('')
// 배치 ⑤ (R057) — 문서에 이미 올라가 있는 붙임 (반려 후 재상신 시 보존 대상).
// 새로 올린 것과 합쳐 부모 문서 attachments 에 기록한다 — 부모가 단일 원천이다.
const existingAttachments = ref([])
// 붙임이 저장은 됐지만 '링크로 보기' 공유가 안 걸린 경우의 안내 (상신은 계속된다)
const shareNotice = ref('')
const removeNotice = ref('')   // ER-017 — 폼에서 지운 기존 붙임 중 드라이브에서 못 지운 것 안내
const rejectInfo = ref(null)
const showRestore = ref(false)
const showConfirm = ref(false)
const { showConfirm: askConfirm } = useDialog()
// R081 — 상신 중 붙임 업로드 진행 표시 (접수 화면과 같은 방식). 오류는 모달 안에 남겨 재시도를 유도한다.
const uploadProgress = ref('')
const uploadPercent = ref(0)
const uploadError = ref('')
// 상신 확인 창에 보여 줄 "부여될 번호". 재상신은 기존 번호, 새 상신은 카운터 +1 (예정).
const expectedNo = ref('')

const currentFormComponent = computed(() => formComponents[docForm.value] || null)
// 폼(및 그 안의 편집기)을 **의도적으로 다른 내용으로 갈아끼울 때만** 재마운트시키는 키 (v2.1 배치 ②).
// 복원·새작성에서만 증가한다 — 타이핑·임시저장 중에는 그대로 둬 편집기가 초기화되지 않는다.
// (편집기는 onMounted 에서 초기값을 읽으므로, 복원 시 새 내용을 확실히 싣는 가장 안전한 방법이다.)
const formKey = ref(0)
// 회신 추적 (배치 ③) — 수신 공문에 대한 회신으로 열렸을 때 원 문서 정보. 저장 시 outbound 에 박제된다.
const replyTo = ref(null)

// R084 — 진입 전용화: 「발송 작성」(?form=official)과 회신은 외부발송 전용,
// 「내부 기안」은 내부 3종 전용. 서식 선택기·임시저장 복원 목록이 이 판정을 따른다.
const isOutboundEntry = computed(() => route.query.form === 'official' || !!route.query.replyTo)
const allowedForms = computed(() => isOutboundEntry.value
  ? [DOC_FORM.OFFICIAL]
  : [DOC_FORM.DRAFT, DOC_FORM.PROPOSAL, DOC_FORM.REPORT])
const formLabelOf = (f) => DOC_FORM_LABEL[f] || '기안문'

const myEmail = computed(() => authStore.user?.email || '')
const myFacilityId = computed(() => authStore.profile?.facilityId || '')

// C7 — 보안 규칙은 "프로필 소속 시설"만 허용한다. superadmin이 다른 시설을 보고 있으면 기안이 불가하므로
// 저장 버튼을 누르기 전에 화면에서 미리 막는다.
const blockReason = computed(() => {
  if (!myEmail.value) return '로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.'
  if (!myFacilityId.value) return '소속 시설이 없는 계정은 기안할 수 없어요. 관리자에게 문의해 주세요.'
  // active 필드가 없는 기존 계정은 승인된 것으로 본다 (보안 규칙의 get('active', true) 와 같은 판단)
  if (authStore.profile?.active === false || authStore.profile?.role === 'pending') {
    return '아직 승인되지 않은 계정이에요. 관리자 승인 후에 기안할 수 있어요.'
  }
  if (myFacilityId.value !== authStore.activeFacilityId) {
    return '지금은 내 소속 시설이 아닌 다른 시설을 보고 있어요. 기안은 소속 시설에서만 할 수 있어요. 왼쪽 「현재 시설」을 내 소속 시설로 바꿔 주세요.'
  }
  return ''
})

// 코드가 없는 분류는 카운터 ID를 만들 수 없어 채번이 불가능하다 — 선택지에서 뺀다
const categoryOptions = computed(() => activeCategories.value.filter(c => CATEGORY_CODE_RE.test(c.code || '')))

// 복원한 문서는 분류를 바꿀 수 없다. 분류를 바꾸면 채번 카운터가 달라져,
// 이미 발행된 번호(반려 후 재상신은 그 번호를 유지한다)와 분류가 어긋난다.
// ER-032 — 이 화면에서 번호를 예약한 뒤(첨부 업로드 실패 등으로 상신이 멈춘 경우)도 같은 이유로 잠근다.
const categoryLocked = computed(() => (isRestoredDoc.value || !!existingDraftNo.value) && !!selectedCategoryCode.value)

const categoryBlock = computed(() => {
  // 로드 전에는 판단하지 않는다. 이미 분류가 정해진 문서(복원)는 시설 설정이 깨져 있어도 채번할 수 있다.
  if (!categoriesLoaded.value || selectedCategoryCode.value) return ''
  return activeCategories.value.length > 0
    ? '문서 분류에 코드가 없어 문서번호를 매길 수 없어요. 관리자가 설정 > 문서 분류에서 한 번 저장하면 부여됩니다.'
    : '문서 분류가 없어 문서번호를 매길 수 없어요. 관리자가 설정 > 문서 분류에서 분류를 추가해 주세요.'
})

// R043 — 부서별 결재선. 쓸 수 있는 세트가 하나도 없으면 상신해도 결재가 진행되지 않는다.
// 복원한 문서는 결재선이 이미 문서에 저장돼 있으므로 막지 않는다.
const flowBlock = computed(() => {
  if (!flowsLoaded.value || isRestoredDoc.value || reviewFlows.value.length > 0) return ''
  const myDept = (authStore.profile?.department || '').trim()
  if (!myDept) {
    return '소속 부서가 지정되지 않아 결재선을 정할 수 없어요. 관리자가 설정 > 사용자 관리에서 부서를 지정해 주세요.'
  }
  return `'${myDept}' 부서가 쓸 수 있는 결재선이 없어요. 관리자가 설정 > 결재선 세트에서 이 부서를 적용 부서로 지정해 주세요.`
})

// 기안(저장·상신)을 막는 모든 사유. blockReason(권한)과 나눠 둔 이유는 임시저장 목록 로드다 —
// 분류 설정이 깨진 시설에서도 이미 분류가 정해진 문서는 불러와서 상신할 수 있어야 한다.
const draftBlock = computed(() => blockReason.value || categoryBlock.value || flowBlock.value)

// ER-020 — 결재선에 기안자보다 위 단계가 하나도 남지 않는 경우(기관장이 직접 기안).
// 상신해도 결재할 사람이 없어 문서가 그대로 멈춘다 — 상신 전에 막고 이유를 알린다.
// ER-020 — 결재할 사람이 남지 않는 결재선 (기안자가 그 결재선의 마지막 결재권자 = 기관장 자가 기안).
// 이때는 상신 뒤 **서버 함수**가 시설 결재선 설정을 확인하고 완결까지 처리한다 (B안).
const noApproverLeft = computed(() =>
  submitReviewSteps.value.length > 0 &&
  !submitReviewSteps.value.some(s => !s.isApproved && !isAutoSkipped(s)))

// 기안자가 결재선에 포함돼 있으면 그 이전 단계는 자동생략된다.
// 확인 모달 표시와 상신 저장이 반드시 같은 값을 써야 하므로 한 곳에서만 계산한다
// (applyAutoSkip 은 입력을 깊은 복사하므로 원본 reviewSteps 는 변하지 않는다).
// 이미 승인된 단계가 남아 있으면(= "내 단계부터" 반려로 앞 단계 결재가 확정된 상태) 자동생략을 다시 적용하지 않는다.
// 재적용하면 그 판단을 덮어쓰고 단계 이름에 '(자동생략)'이 겹쳐 붙는다.
const submitReviewSteps = computed(() => {
  if (reviewSteps.value.some(s => s.isApproved)) return reviewSteps.value
  const skipped = applyAutoSkip(
    reviewSteps.value,
    myEmail.value,
    authStore.profile?.name,
    authStore.profile?.department
  )
  // ER-020 — 기안자 본인이 결재선에 들어 있으면 그 단계는 **기안과 동시에 결재된 것**으로 본다.
  // 표시하지 않으면 기안자가 자기 차례가 되는데, 보안 규칙이 자기 문서 결재를 막아
  // 아무도 진행할 수 없는 문서가 된다 (실장이 직접 기안 → "내가 만든 문서는 결재할 수 없다").
  return markDrafterStepApproved(skipped, myEmail.value)
})

// 자동생략된 단계는 결재선 표시에 노출하지 않는다 (표시용 — 저장값에는 그대로 남는다)
const visibleReviewSteps = computed(() => submitReviewSteps.value.filter(s => !isAutoSkipped(s)))

// ── 공문 표시값 (2026-10-28) — 인쇄(Print.vue)와 **같은 함수**(buildSheetModel)로 만든다 ──
// 상신 확인 미리보기는 결재 카드로 그려 공개구분(「/ 공개」)이 빠져 있었다 → 인쇄와 같은 A4 쪽 상자(OfficialDocSheet)로 바꾸고,
// 편집기 A4 쪽 보기도 이 값(본문 제외)으로 머리·꼬리를 그려 잰다(provide → RichEditor 가 inject).
// 서명: 편집 중에는 서명을 읽지 않는다. 내부문서는 결재가 끝나면 이름 옆에 서명이 찍히므로 같은 크기의 빈 자리를 둔다
//   (서명 크기가 결재란 높이를 정한다 — 서명을 등록하지 않은 사람이 있으면 실제 결재란은 이보다 조금 낮다).
const SIGNATURE_SLOT = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"></svg>')
const sheetInput = computed(() => {
  const f = form.value || {}
  const isOfficial = docForm.value === DOC_FORM.OFFICIAL
  return {
    isOutbound: isOfficial,
    recipients: f.recipients || [],
    refs: f.refs || [],
    title: f.title || '',
    org: settingsStore,
    proposalReason: docForm.value === DOC_FORM.PROPOSAL ? (f.proposalReason || '') : '',
    attachments: f.attachments || [],
    // 외부발송 발송본에는 결재 서명을 넣지 않는다 (Print 와 같은 규칙)
    approvalLine: buildApprovalLine({
      drafterName: authStore.profile?.name || '', drafterEmail: myEmail.value,
      steps: submitReviewSteps.value, withSign: !isOfficial, signatureOf: () => SIGNATURE_SLOT
    }),
    draftNo: expectedNo.value ? (existingDraftNo.value ? expectedNo.value : `${expectedNo.value} (예정)`) : (existingDraftNo.value || '(상신 시 부여)'),
    effectiveDate: String(f.effectiveDate || ''),
    disclosure: disclosure.value,
    disclosureReason: disclosure.value === '공개' ? '' : disclosureReason.value
  }
})
// 편집기 쪽 보기용 — 본문 없이 (본문은 편집기 자체다)
const editorSheet = computed(() => buildSheetModel(sheetInput.value))
provide(DOC_SHEET_KEY, editorSheet)
// 상신 확인 미리보기용 — 저장될 본문까지 (Print 처럼 살균한 HTML)
const previewSheet = computed(() => {
  const body = form.value?.body || ''
  return buildSheetModel({ ...sheetInput.value, body, bodyFormat: 'html', bodyHtml: sanitizeHtml(body) })
})

const formatWhen = (v) => {
  const ms = toMillis(v)
  return ms ? new Date(ms).toLocaleString('ko-KR') : '시각 미기록'
}

// 세트를 고르면 그 단계를 깊은 복사해서 쓴다 — 자동생략·승인 표시가 시설 설정 원본을 오염시키면 안 된다
const selectFlow = (name) => {
  const flow = reviewFlows.value.find(f => f.name === name)
  if (!flow) return
  selectedFlowName.value = flow.name
  reviewSteps.value = JSON.parse(JSON.stringify(flow.steps))
}

const selectCategory = (code) => {
  const cat = categoryOptions.value.find(c => c.code === code)
  if (!cat) return
  selectedCategoryCode.value = cat.code
  selectedCategoryName.value = cat.name || ''
}

// 문서에 남길 결재선 세트 이름. 세트가 없어 기존 steps 를 쓴 경우엔 필드 자체를 쓰지 않는다.
// 복원한 문서는 이미 저장된 값을 그대로 둔다 (덮어쓰면 어느 결재선을 탔는지가 지워진다).
const reviewFlowNameField = () =>
  (!isRestoredDoc.value && selectedFlowName.value) ? { reviewFlowName: selectedFlowName.value } : {}

// ── 작성 중 내용 자동 보관 ──
// 1.5초 멈추면 이 브라우저(localStorage)에 폼을 저장한다. 서버 임시저장과 달리 사용자가 누르지 않아도 되고,
// 새로고침·브라우저 종료·새 버전 적용으로 화면이 사라져도 살아남는다. 붙임 파일 실체(File)는 저장할 수 없어 메타만 빼고 남긴다.
// 열쇠는 사용자·진입 종류(내부/발송)별 — 두 화면이 서로의 보관본을 덮지 않는다.
const localDraft = ref(null)
const autosaveKey = computed(() => `draftAutosave:${authStore.user?.uid || 'anon'}:${isOutboundEntry.value ? 'out' : 'in'}`)
const isFormBlank = () => {
  const f = form.value || {}
  return !(f.title || '').trim() && isBlankHtml(f.body) && !(f.recipients || []).length && !(f.proposalReason || '').trim() && !(f.summary || '').trim()
}
const saveLocalDraft = () => {
  if (loading.value || submittedNo.value) return
  try {
    if (isFormBlank()) { localStorage.removeItem(autosaveKey.value); return }
    const { attachments, ...rest } = form.value || {}
    localStorage.setItem(autosaveKey.value, JSON.stringify({
      docId: docId.value || '', docForm: docForm.value, form: rest,
      disclosure: disclosure.value, disclosureReason: disclosureReason.value,
      retentionCode: retentionTouched.value ? retentionCode.value : '',
      categoryCode: selectedCategoryCode.value, title: rest.title || '', savedAt: Date.now()
    }))
  } catch (e) { /* 저장 공간 부족 등 — 자동 보관은 보조 장치라 조용히 넘긴다 */ }
}
const clearLocalDraft = () => { try { localStorage.removeItem(autosaveKey.value) } catch (e) {} ; localDraft.value = null }
let autosaveTimer = null
watch([form, docForm, disclosure, disclosureReason, retentionCode], () => {
  clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(saveLocalDraft, 1500)
}, { deep: true })
onBeforeUnmount(() => { clearTimeout(autosaveTimer); saveLocalDraft() })
const readLocalDraft = () => {
  try {
    const raw = localStorage.getItem(autosaveKey.value)
    if (!raw) return null
    const d = JSON.parse(raw)
    return d && d.form ? d : null
  } catch (e) { return null }
}
// 이어쓰기 — 보관본에 문서 ID가 있으면 그 문서를 먼저 복원(결재선·번호·붙임 기록)하고 그 위에 보관본 내용을 얹는다
const applyLocalDraft = async () => {
  const d = localDraft.value
  if (!d) return
  localDraft.value = null
  showRestore.value = false
  if (d.docId) {
    try {
      const snap = await getDoc(doc(db, 'documents', d.docId))
      if (snap.exists()) await restore({ id: snap.id, ...snap.data() })
    } catch (e) { /* 문서를 못 읽으면 새 문서로 이어 쓴다 */ }
  } else if (d.docForm && d.docForm !== docForm.value) {
    selectForm(d.docForm)
  }
  form.value = { ...(form.value || {}), ...d.form, attachments: form.value?.attachments || [] }
  if (d.disclosure) disclosure.value = d.disclosure
  disclosureReason.value = d.disclosureReason || ''
  if (!docId.value && d.categoryCode && categoryOptions.value.some(c => c.code === d.categoryCode)) selectCategory(d.categoryCode)
  if (isRetentionCode(d.retentionCode)) onRetentionPick(d.retentionCode)
  formKey.value++
}
const discardLocalDraft = () => clearLocalDraft()

const load = async () => {
  loading.value = true
  loadError.value = ''
  restoreError.value = ''
  try {
    const snap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'reviewFlow'))
    const data = snap.exists() ? snap.data() : null
    const allFlows = Array.isArray(data?.flows) ? data.flows : []
    // R043 — 부서마다 결재권자가 다르므로 **내 부서용 세트만** 고를 수 있다.
    // 적용 부서가 비어 있는 세트는 전 부서 공용이다(이 기능 이전에 만든 세트 포함 — 하위호환).
    // 부서가 없는 사람은 폴백을 두지 않는다.
    //   → 조용히 남의 부서 결재선으로 올라가는 것보다, 막고 안내하는 편이 안전하다.
    const myDept = (authStore.profile?.department || '').trim()
    reviewFlows.value = allFlows.filter(f => {
      const d = (f.departments || []).filter(Boolean)
      return d.length === 0 || (myDept && d.includes(myDept))
    })
    if (reviewFlows.value.length > 0) {
      const initial = reviewFlows.value.find(f => f.isDefault) || reviewFlows.value[0]
      selectFlow(initial.name)
    } else {
      selectedFlowName.value = ''
      reviewSteps.value = Array.isArray(data?.steps) ? data.steps : []
    }
    // 업무 분류 — 비활성 분류는 기존 문서의 기록 유지용이므로 새 기안 선택지에서 뺀다
    // (active 필드가 없는 옛 분류는 활성으로 본다)
    const catSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'categories'))
    const items = catSnap.exists() && Array.isArray(catSnap.data().items) ? catSnap.data().items : []
    activeCategories.value = items.filter(c => c.active !== false)
    selectedCategoryCode.value = ''
    selectedCategoryName.value = ''
    if (categoryOptions.value.length > 0) selectCategory(categoryOptions.value[0].code)
    categoriesLoaded.value = true
    flowsLoaded.value = true
    // 시설 설정의 공개구분은 **기본값**으로만 쓴다 — 실제로 찍히는 것은 문서에 저장된 값이다 (R047)
    if (settingsStore.orgDisclosure) disclosure.value = settingsStore.orgDisclosure
    // 보존기간 기본값 (v2.1.62) — 분류(items[].retention)는 위에서 읽은 분류 문서, 외부발송·수신은 settings/retention.
    //   못 읽어도 기안은 막지 않는다 — 기본값 없이 직접 고르게 된다.
    try {
      const retSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'retention'))
      const r = retSnap.exists() ? retSnap.data() : {}
      retentionDefaults.value = { categories: items, outbound: r.outbound || '', inbound: r.inbound || '' }
    } catch (e) {
      retentionDefaults.value = { categories: items, outbound: '', inbound: '' }
    }
    if (!retentionTouched.value) retentionCode.value = retentionDefault.value
  } catch (e) {
    loadError.value = '기안 화면을 준비하지 못했어요. 잠시 후 다시 시도해 주세요.'
    loading.value = false
    return
  }
  if (!blockReason.value && reviewSteps.value.length > 0) await loadRestoreCandidates()
  // 배치 ③ — 수신 공문에서 '회신 작성'으로 들어온 경우(?replyTo=수신문서ID) 외부발송 폼을 미리 채운다.
  if (route.query.replyTo && !blockReason.value) await startReply(String(route.query.replyTo))
  // R083 — 사이드바 「공문 발송 기안」(?form=official)으로 들어오면 외부발송 서식을 미리 고른다.
  else if (route.query.form === 'official' && !blockReason.value) selectForm(DOC_FORM.OFFICIAL)
  loading.value = false
  // 자동 보관본이 있으면 배너로 묻는다 (자동 복원하지 않는다 — 회신 진입처럼 의도가 다른 경우가 있다)
  localDraft.value = route.query.replyTo ? null : readLocalDraft()
}

// 회신 작성 진입 — 원 수신 문서를 읽어 외부발송 초안을 미리 채운다 (킥오프 TDD 4).
// 링크는 outbound 에 replyToDocId 로만 저장한다(단일 원천). 원 수신 문서에는 쓰지 않아 접수 흐름을 안 건드린다.
const startReply = async (inboundId) => {
  try {
    const s = await getDoc(doc(db, 'documents', inboundId))
    if (!s.exists()) return
    const src = s.data()
    if (src.docType && src.docType !== DOC_TYPE.INBOUND) return   // 수신 공문에만 회신
    selectForm(DOC_FORM.OFFICIAL)
    replyTo.value = {
      id: inboundId,
      receiptNo: src.receiptNo || '',
      title: src.title || ''
    }
    // 받는 곳은 원 수신 공문의 발신기관, 제목은 '회신:' 접두 — 사용자가 고칠 수 있다
    form.value = {
      title: src.title ? `회신: ${src.title}` : '회신',
      recipients: src.senderOrg ? [src.senderOrg] : [],
      refs: []
    }
    existingAttachments.value = []   // 회신은 새 문서 — 붙임 기록도 새로 시작
    formKey.value++
    showRestore.value = false   // 회신 진입 시 복원 배너는 접어 혼동 방지
  } catch (e) { /* 회신 프리필 실패는 빈 외부발송으로 열리게 둔다 */ }
}

// T012 — 내가 쓴 '작성중' 문서 목록 (등호 필터만 사용, 본문은 읽지 않는다 — C8)
const loadRestoreCandidates = async () => {
  try {
    const snap = await getDocs(query(
      collection(db, 'documents'),
      where('facilityId', '==', authStore.activeFacilityId),
      // v2.1 — 외부발송(outbound)도 같은 기안 화면에서 이어 쓴다 ('in' 은 등호 필터라 색인 부담 동일)
      where('docType', 'in', [DOC_TYPE.INTERNAL, DOC_TYPE.OUTBOUND]),
      where('drafterEmail', '==', myEmail.value),
      where('status', '==', INTERNAL_STATUS.DRAFTING)
    ))
    restoreCandidates.value = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      // R084 — 진입 전용화: 발송 작성에는 외부발송 임시저장만, 내부 기안에는 내부 것만 보인다
      .filter(d => isOutboundEntry.value
        ? d.docType === DOC_TYPE.OUTBOUND
        : d.docType !== DOC_TYPE.OUTBOUND)
    showRestore.value = restoreCandidates.value.length > 0
  } catch (e) {
    restoreError.value = e.code === 'failed-precondition'
      ? '임시저장 목록을 불러오려면 Firestore 색인이 필요해요. 관리자에게 색인 생성을 요청해 주세요. (documents: facilityId + docType + drafterEmail + status) 새 기안 작성은 그대로 가능해요.'
      : '임시저장 목록을 불러오지 못했어요. 새 기안 작성은 그대로 가능해요.'
  }
}

const deletingId = ref('')

// M50 — 안 쓸 초안 삭제. 규칙(T036a)이 이미 허용하는 범위(작성중 + draftNo 없음 + 내 기안)에
// 화면만 없던 것을 붙인 것이다. 사용설명서를 쓰다가 "버린 초안을 지울 방법이 없다"로 발견됐다.
// ⚠️ 순서 고정: 본문(content/main) → 부모. 규칙의 canAccessParent()가 부모 존재를 요구하므로
//    부모를 먼저 지우면 본문 삭제가 거부되어 고아 본문이 남는다.
const deleteDraft = async (cand) => {
  if (!await askConfirm('초안 지우기', `'${cand.title || '(제목 없음)'}' 초안을 지웁니다.\n\n지운 초안은 되돌릴 수 없습니다.`)) return
  deletingId.value = cand.id
  restoreError.value = ''
  try {
    await deleteDoc(doc(db, 'documents', cand.id, 'content', 'main'))
    await deleteDoc(doc(db, 'documents', cand.id))
    restoreCandidates.value = restoreCandidates.value.filter(c => c.id !== cand.id)
    if (restoreCandidates.value.length === 0) showRestore.value = false
  } catch (e) {
    restoreError.value = '초안을 지우지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    deletingId.value = ''
  }
}

const restore = async (cand) => {
  showRestore.value = false
  saveError.value = ''
  try {
    const snap = await getDoc(doc(db, 'documents', cand.id, 'content', 'main'))
    docForm.value = cand.docForm || DOC_FORM.DRAFT
    form.value = { title: cand.title || '', ...(snap.exists() ? snap.data() : {}) }
    // 배치 ⑤ + R081 — content 붙임 메타(과거 저장분)는 파일 실체가 없어 업로드 불가한
    // 유령 목록이다. 복원 화면에 올리지 않는다 (전 서식). 이미 업로드된 붙임은 부모(existingAttachments)가 진실.
    // ER-013 — 그 부모 붙임을 폼 목록에 **보이게** 싣는다('업로드됨 ✓'). 안 보이니 사용자가 같은 파일을 다시 올려
    // 붙임이 두 벌씩 기록됐다(예: 붙임 1~4 중 3·4가 1·2와 같은 파일). 폼에서 지우면 상신 때 기록에서 빠진다.
    existingAttachments.value = Array.isArray(cand.attachments) ? cand.attachments : []
    form.value.attachments = existingAttachments.value.map(a => ({ ...a }))
    if (cand.docType === DOC_TYPE.OUTBOUND) form.value.plannedSendMethod = cand.plannedSendMethod || ''
    formKey.value++   // 편집기를 새 본문으로 재마운트
    docId.value = cand.id
    contentFailed.value = !snap.exists()
    // 문서에 결재선이 있으면 그것을 쓴다 — 시설 기본 결재선으로 덮으면 반려로 보존된 승인 기록이 사라진다
    if (Array.isArray(cand.reviewSteps) && cand.reviewSteps.length > 0) reviewSteps.value = cand.reviewSteps
    // 결재선이 정해진 문서이므로 세트 선택을 잠근다. 이름은 표시용으로만 쓴다(저장값은 문서에 있는 것을 유지)
    isRestoredDoc.value = true
    selectedFlowName.value = cand.reviewFlowName || ''
    disclosure.value = cand.disclosure || '공개'
    disclosureReason.value = cand.disclosureReason || ''
    // 보존기간 — 문서에 있으면 그 값(기안자가 정한 것), 없으면(이 기능 전 초안) 기본값을 따라간다
    retentionTouched.value = isRetentionCode(cand.retentionCode)
    // 분류도 이미 정해진 문서다 — 표시만 하고 바꾸지 못하게 한다 (categoryLocked).
    // 분류가 없는 문서(이 기능 전에 저장된 초안)는 잠그지 않는다 — 잠그면 채번을 못 해 상신 자체가 막힌다.
    if (cand.categoryCode) {
      selectedCategoryCode.value = cand.categoryCode
      selectedCategoryName.value = cand.categoryName || ''
    }
    retentionCode.value = retentionTouched.value ? cand.retentionCode : retentionDefault.value
    // 재상신은 같은 문서이므로 기안번호를 다시 발급하지 않는다 (규칙도 draftNo 변경을 거부한다)
    existingDraftNo.value = cand.draftNo || ''
    rejectInfo.value = cand.rejectReason
      ? { reason: cand.rejectReason, by: cand.rejectedByName || cand.rejectedBy || '' }
      : null
  } catch (e) {
    saveError.value = '임시저장한 본문을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  }
}

// 서식을 바꾸면 서식마다 입력 항목이 달라 제목만 남기고 비운다.
const selectForm = (next) => {
  if (next === docForm.value) return
  // v2.1 — 이미 저장된 문서는 내부↔외부발송 경계를 못 넘는다: docType 이 create 시점에 박제되고
  // 규칙이 docType 변경을 거부하므로, 서식만 바꾸면 유형-서식 짝(internal+official)이 깨진다.
  const crosses = (next === DOC_FORM.OFFICIAL) !== (docForm.value === DOC_FORM.OFFICIAL)
  if (docId.value && crosses) {
    saveError.value = '이미 저장된 문서는 내부문서 ↔ 외부발송을 오갈 수 없어요. [새 기안 작성]으로 새로 시작해 주세요.'
    return
  }
  docForm.value = next
  form.value = { title: form.value.title || '' }
}

const parentFields = () => ({
  facilityId: authStore.activeFacilityId,
  // v2.1 — 서식이 유형을 정한다: 외부발송(official) 서식이면 outbound, 그 외는 internal (규칙이 짝을 강제)
  docType: docForm.value === DOC_FORM.OFFICIAL ? DOC_TYPE.OUTBOUND : DOC_TYPE.INTERNAL,
  // 수신처·참조(R055)는 본문(content)이 아니라 부모에 둔다 — 대장·인쇄가 본문을 안 읽고도 표시해야 한다
  ...(docForm.value === DOC_FORM.OFFICIAL
    ? { recipients: form.value.recipients || [], refs: form.value.refs || [], plannedSendMethod: form.value.plannedSendMethod || '' }
    : {}),
  // 회신 추적(배치 ③) — 원 수신 문서 링크 + 표시용 스냅샷(별도 읽기 없이 대장·상세에 표시)
  ...(replyTo.value
    ? { replyToDocId: replyTo.value.id, replyToReceiptNo: replyTo.value.receiptNo, replyToTitle: replyTo.value.title }
    : {}),
  docForm: docForm.value,
  status: INTERNAL_STATUS.DRAFTING,
  drafterEmail: myEmail.value,
  drafterName: authStore.profile?.name || '',
  title: form.value.title || '',
  reviewSteps: reviewSteps.value,
  reviewerEmails: extractReviewerEmails(reviewSteps.value),
  // 수신 공문의 category(코드)·categoryName 과 섞지 않는다 — 내부문서는 이 두 필드만 쓴다 (T033c)
  categoryCode: selectedCategoryCode.value,
  categoryName: selectedCategoryName.value,
  // 공개구분은 문서마다 정한다 (R047). 시설 설정값은 기본값으로만 쓰인다.
  disclosure: disclosure.value,
  disclosureReason: disclosure.value === '공개' ? '' : disclosureReason.value,
  // 보존기간 (v2.1.62) — 코드만 저장한다. 고르지 않았으면 null(미지정) — 상신은 askSubmit 이 막는다
  retentionCode: isRetentionCode(retentionCode.value) ? retentionCode.value : null,
  ...reviewFlowNameField()
  // assigneeEmail 은 넣지 않는다 — 규칙이 내부문서 생성 시 이 필드를 거부한다 (C5)
})

// 본문 저장 (v2.1 배치 ②) — 폼 서식(기안문·품의서·외부발송)의 본문은 편집기 HTML 이다.
// 저장 전에 살균하고 bodyFormat:'html' 을 박제한다 (표시 시 이 플래그로 v-html/pre 를 가른다 — 하위호환).
// 보고(gdoc) 서식은 본문 편집기를 안 쓰므로 그대로 둔다.
const writeContent = (id) => {
  const payload = { ...form.value, updatedAt: new Date() }
  if (DOC_FORM_BODY[docForm.value] === 'form' && typeof payload.body === 'string') {
    payload.body = sanitizeHtml(payload.body)
    payload.bodyFormat = 'html'
  }
  // 배치 ⑤ (R057) + R081 — 붙임은 content 에 저장하지 않는다 (전 서식). 파일 실체(File)는 저장이
  // 안 되므로 메타만 남기면 복원해도 업로드할 수 없는 유령 목록이 되고, _file 이 섞이면 Firestore
  // 쓰기 자체가 죽는다. 실제 기록은 상신 시 부모 문서 attachments 한 곳뿐이다 (같은 사실 두 곳 = 드리프트).
  delete payload.attachments
  delete payload.plannedSendMethod   // 발송 방법(예정)은 부모 문서에만 — 대장·인쇄·상세가 본문을 안 읽고 본다
  return setDoc(doc(db, 'documents', id, 'content', 'main'), payload)
}

// C1 — 부모 문서를 먼저 "커밋 완료"한 뒤에 본문을 쓴다. WriteBatch·runTransaction 으로 묶으면
// 규칙의 exists() 가 요청 시작 시점의 DB를 보기 때문에 본문 쓰기가 거부된다.
const saveDraft = async () => {
  if (draftBlock.value) return false
  saving.value = true
  saveError.value = ''
  contentFailed.value = false

  // 1단계: 부모 문서
  try {
    if (!docId.value) {
      const ref = doc(collection(db, 'documents'))
      await setDoc(ref, { ...parentFields(), createdAt: new Date(), updatedAt: new Date() })
      docId.value = ref.id   // ← 부모 커밋이 끝난 뒤에만 docId 가 생긴다
    } else {
      await updateDoc(doc(db, 'documents', docId.value), {
        docForm: docForm.value,
        // v2.1 — 외부발송이면 수신처·참조도 부모에 갱신 (신규 parentFields 와 같은 재료 — 한쪽만 고치면 어긋난다)
        ...(docForm.value === DOC_FORM.OFFICIAL
          ? { recipients: form.value.recipients || [], refs: form.value.refs || [], plannedSendMethod: form.value.plannedSendMethod || '' }
          : {}),
        title: form.value.title || '',
        reviewSteps: reviewSteps.value,
        reviewerEmails: extractReviewerEmails(reviewSteps.value),
        categoryCode: selectedCategoryCode.value,
        categoryName: selectedCategoryName.value,
        // 공개구분은 신규(parentFields)에만 있고 여기 없었다 — 첫 임시저장 뒤 바꾸면
        // 화면·상신 검증은 새 값을 보는데 **저장·인쇄는 옛 값**이 나갔다 (ER-004 계열).
        // 상신(submitDraft)도 saveDraft 를 먼저 거치므로 이 한 곳이 구멍의 전부다.
        disclosure: disclosure.value,
        disclosureReason: disclosure.value === '공개' ? '' : disclosureReason.value,
        // 보존기간 — 신규(parentFields)와 같은 재료 (공개구분이 한쪽에만 있던 ER-004 계열을 되풀이하지 않는다)
        retentionCode: isRetentionCode(retentionCode.value) ? retentionCode.value : null,
        ...reviewFlowNameField(),
        updatedAt: new Date()
      })
    }
  } catch (e) {
    saveError.value = SAVE_FAIL_MSG
    saving.value = false
    return false
  }

  // 2단계: 본문 (부모가 이미 존재하므로 규칙의 exists() 를 통과한다)
  try {
    await writeContent(docId.value)
  } catch (e) {
    contentFailed.value = true   // C3 — 원자성이 없으므로 껍데기 문서가 남는다
    saving.value = false
    return false
  }

  savedAt.value = new Date().toLocaleString('ko-KR')
  saving.value = false
  return true
}

const retryContent = async () => {
  if (!docId.value) return
  saving.value = true
  try {
    await writeContent(docId.value)
    contentFailed.value = false
    savedAt.value = new Date().toLocaleString('ko-KR')
  } catch (e) {
    saveError.value = SAVE_FAIL_MSG
  } finally {
    saving.value = false
  }
}

const askSubmit = () => {
  saveError.value = ''
  if (draftBlock.value) return
  if (!(form.value.title || '').trim()) {
    saveError.value = '제목을 입력해 주세요.'
    return
  }
  // 보고 서식은 PDF 사본이 없으면 규칙이 상신을 거부한다 (hasSnapshot)
  if (requiresSnapshot(docForm.value) && !form.value.snapshotFileId) {
    saveError.value = '보고 서식은 PDF 사본을 먼저 첨부해야 상신할 수 있어요.'
    return
  }
  // 외부발송(R055) — 수신처 없는 공문은 발송 대상이 없다. 상신 전에 막는다.
  if (docForm.value === DOC_FORM.OFFICIAL && !(form.value.recipients || []).length) {
    saveError.value = '외부발송 공문은 수신처를 1곳 이상 추가해야 상신할 수 있어요.'
    return
  }
  // 발송 방법(예정)은 작성 단계에서 정한다 — 발송 확정 패널에 미리 채워지고 그때 바꿀 수 있다
  if (docForm.value === DOC_FORM.OFFICIAL && !form.value.plannedSendMethod) {
    saveError.value = '외부발송 공문은 발송 방법을 골라야 상신할 수 있어요. (발송 확정 때 바꿀 수 있어요)'
    return
  }
  // R047 — 비공개·부분공개는 근거(정보공개법 제9조 제1항의 호)를 밝혀야 한다.
  // 사유 없이 나가면 공문서 하단에 '비공개'만 찍혀 왜 비공개인지 설명할 수 없다.
  if (disclosure.value !== '공개' && !disclosureReason.value) {
    saveError.value = `${disclosure.value} 문서는 사유(정보공개법 제9조 제1항의 호)를 함께 골라야 상신할 수 있어요.`
    return
  }
  // 보존기간 (v2.1.62) — 상신 뒤에는 기안자가 바꿀 수 없으므로 상신 전에 반드시 정한다
  if (!isRetentionCode(retentionCode.value)) {
    saveError.value = '보존기간을 골라야 상신할 수 있어요. (상신 뒤에는 관리자만 바꿀 수 있어요)'
    return
  }
  // R081 — 직전 상신의 진행·오류 표시가 남아 있지 않게 비우고 연다
  uploadProgress.value = ''
  uploadPercent.value = 0
  uploadError.value = ''
  expectedNo.value = existingDraftNo.value || ''
  showConfirm.value = true
  // 번호 미리보기 — 창을 먼저 열고 뒤에 채운다 (카운터 읽기가 느려도 상신 흐름을 막지 않는다)
  if (!existingDraftNo.value) {
    const isOfficial = docForm.value === DOC_FORM.OFFICIAL
    const code = isOfficial ? 'OUTBOUND' : selectedCategoryCode.value
    const name = isOfficial ? settingsStore.orgName : selectedCategoryName.value
    peekNextSeq(authStore.activeFacilityId, code).then(seq => {
      if (seq && name && showConfirm.value) expectedNo.value = `${name}-${seq}`
    })
  }
}

// T018 — 상신 후 다음 결재자에게 Slack 결재 요청 알림.
// 다음 결재자 판정 기준은 DocDetailModal.approveReview 와 같다: 승인되지 않은 첫 비생략 단계
// (자동생략 단계는 applyAutoSkip 이 isApproved:true 로 만들어 두므로 자연히 건너뛰어지고,
//  '내 단계부터' 반려로 보존된 앞 단계 승인 기록도 isApproved 로 걸러진다).
const notifySubmitToSlack = async (draftNo) => {
  const nextStep = submitReviewSteps.value.find(s => !s.isApproved && !isAutoSkipped(s))
  if (!nextStep?.email) return
  // 아래 await 사이에 '새 기안 작성'으로 화면이 초기화될 수 있으므로 문구 재료를 먼저 잡아 둔다
  const title = form.value.title
  const label = formLabelOf(docForm.value)
  const ms = []
  const mk = (email, name) => { const m = mention(email, name, settingsStore.slackMemberMap); ms.push(m); return m.slack }
  let who = mk(nextStep.email, nextStep.name)
  const pushTo = [nextStep.email]   // R064 — 푸시 대상 (부재 시 대리인도 함께)
  // 결재자가 부재 중이면 대리인도 함께 멘션한다 (프로필을 못 읽으면 결재자만 멘션하고 진행)
  try {
    const snap = await getDocs(query(
      collection(db, 'users'),
      where('facilityId', '==', authStore.activeFacilityId),
      where('email', '==', nextStep.email)
    ))
    const profile = snap.docs[0]?.data()
    if (profile && isEffectivelyAbsent(profile) && profile.delegateEmail) {
      who += ` ${mk(profile.delegateEmail, profile.delegateName)}(대리)`
      pushTo.push(profile.delegateEmail)
    }
  } catch (e) { /* 대리인 정보 없이 결재자만 멘션 */ }
  sendNotify(settingsStore,
    `${who} 📋 *[${draftNo}] ${title}* (${label}) 문서 결재를 요청드립니다.${getAppLink()}`, ms)
  // R064·R087 — 휴대폰 푸시. 제목은 넣지 않되(잠금화면 개인정보 — 기준 9) 종류·기안자·진행 단계로 구체화한다.
  sendPush({
    facilityId: authStore.activeFacilityId, toEmails: pushTo, kind: 'approval',
    title: '✍️ 결재 요청 — 내 차례',
    body: pushBody(`[${draftNo}]`, label,
      authStore.profile?.name ? `${authStore.profile.name} 기안` : '',
      stepLabel(submitReviewSteps.value)),
    link: docLink(docId.value), docId: docId.value
  })
}

// 배치 ⑤ (R057) + R081 — 붙임을 드라이브 `{발송|내부}/{기안번호}/`에 올리고 부모 문서에 기록할
// patch 조각을 돌려준다 (올릴 것이 없으면 null). 외부발송은 '발송', 내부문서(기안문·품의서)는 '내부' 폴더.
// 하나라도 실패하면 예외 — 상신을 멈춘다 (반쪽 기록 방지). 번호는 이미 문서에 예약돼 있으므로(ER-032)
// 재시도해도 결번이 없고, 이미 성공한 파일은 fileId 가 박혀 재시도에서 다시 올라가지 않는다.
// ER-017 — 복원한 기존 붙임을 폼에서 지웠으면 드라이브 파일도 휴지통으로 보낸다 (30일 복구 가능).
// 문서 상세의 첨부 삭제와 같은 규율: 함수 경로로 올린 파일만 지울 수 있고, 지우지 못한 파일은
// 기록을 보존해 돌려준다 (조용한 미아 방지 — 기록에서만 빠지고 드라이브에 남던 것이 이 오류의 본체).
const trashRemovedAttachments = async (items) => {
  const keptIds = new Set(items.filter(f => f.fileId).map(f => f.fileId))
  const removed = existingAttachments.value.filter(a => a.fileId && !keptIds.has(a.fileId))
  if (removed.length === 0) return []
  const unremovable = []
  for (let i = 0; i < removed.length; i++) {
    const att = removed[i]
    uploadProgress.value = `지운 붙임 정리 중... (${i + 1}/${removed.length}) ${att.name}`
    if (!settingsStore.driveConnectedAt || att.storageVia !== 'function') { unremovable.push(att); continue }
    try {
      await deleteViaFunction({ facilityId: authStore.activeFacilityId, fileId: att.fileId })
    } catch (e) {
      console.warn('지운 붙임 드라이브 삭제 실패:', att.name, e)
      unremovable.push(att)
    }
  }
  if (unremovable.length > 0) {
    removeNotice.value = `목록에서 지운 붙임 ${unremovable.length}개(${unremovable.map(a => a.name).join(', ')})는 드라이브에서 삭제하지 못해 문서 기록에 남겨 두었어요. 문서 상세의 첨부 삭제나 드라이브에서 직접 지워 주세요.`
  }
  return unremovable
}

const uploadPendingAttachments = async (draftNo) => {
  const driveCategory = docForm.value === DOC_FORM.OFFICIAL ? '발송' : '내부'
  const items = form.value.attachments || []
  const pending = items.filter(f => f._file)
  // ER-017 — 폼에서 지운 기존 붙임은 드라이브 휴지통으로. 못 지운 것은 기록에 그대로 남긴다.
  const unremovable = await trashRemovedAttachments(items)
  // ER-013 — 올릴 것이 없어도, 복원한 붙임을 폼에서 지웠으면 부모 기록을 그에 맞춰 줄여야 한다.
  if (pending.length === 0) {
    const kept = [...items.filter(f => f.fileId), ...unremovable]
    if (kept.length === existingAttachments.value.length) return null
    existingAttachments.value = kept
    return { attachments: kept, attachmentCount: kept.length, driveCategory }
  }
  // R067 — 서버(함수) 경유가 정본 경로. 시설이 드라이브 연결을 안 했으면 함수가
  // "관리자에게 [설정 > 드라이브 연결] 요청" 메시지로 거부한다 (TDD 4).
  if (!settingsStore.driveConnectedAt) {
    throw new Error('이 시설은 드라이브가 연결되지 않아 붙임을 올릴 수 없어요. 관리자에게 [설정 > 드라이브 연결]을 요청하거나, 붙임을 제거하고 상신해 주세요.')
  }
  // 30MB 이상은 저장소 규칙이 "권한 없음"으로만 거부한다 — 하나라도 있으면 아무것도 올리기 전에 이유를 알리고 멈춘다
  const tooBig = pending.map(f => oversizeMessage(f._file)).filter(Boolean)
  if (tooBig.length > 0) {
    pending.forEach(f => { if (oversizeMessage(f._file)) f.status = 'error' })
    throw new Error(tooBig.join(' '))
  }
  let folderId = ''
  let notShared = 0        // 저장은 됐지만 '링크로 보기' 공유가 안 걸린 파일 수 (조직 정책 — 함수도 같은 신호를 준다)
  for (let i = 0; i < pending.length; i++) {
    const item = pending[i]
    // 진행 표시 — 접수 화면(Receive)과 같은 문구 형식. 상신 확인 모달이 이 값을 그린다.
    uploadProgress.value = `붙임 업로드 중... (${i + 1}/${pending.length}) ${item.name}`
    uploadPercent.value = Math.round((i / pending.length) * 100)
    try {
      const r = await uploadViaFunction({
        facilityId: authStore.activeFacilityId, docNo: draftNo, category: driveCategory, file: item._file
      })
      if (r.shared === false) notShared++
      Object.assign(item, {
        status: 'uploaded',
        fileId: r.fileId,
        fileUrl: r.fileUrl,
        name: r.fileName || item.name,
        mimeType: item._file.type,
        uploadedAt: new Date().toISOString(),
        storageVia: 'function'      // 감사 추적 — 어느 통로로 올라갔나 (TDD 5)
      })
      folderId = r.folderId || folderId
      delete item._file
    } catch (e) {
      item.status = 'error'   // 폼 목록에도 어느 파일이 실패했는지 남긴다
      throw new Error(`붙임 '${item.name}' 업로드에 실패해 상신을 멈췄어요. ${e.message || '네트워크를 확인하고 다시 상신해 주세요.'}`)
    }
  }
  uploadPercent.value = 100
  uploadProgress.value = '붙임 업로드 완료!'
  // 기록 = 폼 목록 중 fileId 가 박힌 것 전부 (복원된 기존 붙임 + 이번에 올린 것, 순서 그대로).
  // ER-013 — 폼 목록이 곧 사용자가 보고 확인한 목록이다. 폼에서 지운 기존 붙임은 여기서 자연히 빠지고,
  // 재시도로 이미 fileId 가 박힌 파일은 pending 에서 걸러져 두 번 올라가지 않는다.
  const merged = [...items.filter(f => f.fileId), ...unremovable]
  existingAttachments.value = merged
  // 공유가 안 걸린 파일이 있으면 상신은 계속하되 사용자에게 알린다 (조용히 넘기지 않는다).
  // 파일은 드라이브에 있고 폴더 권한으로 열 수 있다 — '링크로 열기'만 안 되는 상태다.
  if (notShared > 0) {
    shareNotice.value = `붙임 ${notShared}개는 저장됐지만 '링크로 보기' 공유가 걸리지 않았어요(조직 공유 정책). 파일은 드라이브 폴더에서 열 수 있습니다.`
  }
  const patchPart = { attachments: merged, attachmentCount: merged.length, driveCategory }
  if (folderId) patchPart.driveSubFolderId = folderId
  return patchPart
}

const submitDraft = async () => {
  // ER-006 — 확인 버튼 연타 방어. 버튼의 :disabled 는 재렌더 전 두 번째 클릭을 못 막는다
  // (두 클릭이 같은 틱에 들어온다). 실측: 연타로 채번이 두 번 돌아 **결번**이 생겼다
  // (문서는 -1인데 카운터는 2 — 두 번째 상신 쓰기는 규칙이 거부해 번호만 조용히 탔다).
  // submitting 은 첫 호출이 await 전에 동기로 세우므로, 이 한 줄이 같은 틱의 재진입을 막는다.
  if (submitting.value) return
  submitting.value = true
  uploadError.value = ''
  uploadProgress.value = ''
  uploadPercent.value = 0
  try {
    // 상신 전에 C1 순서대로 저장해 본문이 반드시 존재하게 만든다.
    const saved = await saveDraft()
    if (!saved) {
      showConfirm.value = false
      return
    }
    // ER-032 — 번호는 첨부를 올리기 **전에 문서에 예약**한다(카운터 +1 과 문서 기록이 한 트랜잭션).
    //   전에는 번호를 화면 메모리에만 들고 있다가 마지막 쓰기에서 붙였다 → 그 사이 창이 닫히면 결번.
    //   이미 번호가 있는 문서(반려·회수 후 재상신, 예약 뒤 창이 닫혔다가 이어쓰기)는 재발급하지 않는다 — 함수가 그 번호를 돌려준다.
    if (!existingDraftNo.value) {
      try {
        // R061 — 외부발송은 '{시설명}-{연번}'(시설 단일 연번), 내부문서는 '{분류}-{연번}'(분류별 연번)
        const numbering = await reserveDraftNo(db, {
          docRef: doc(db, 'documents', docId.value),
          kind: docForm.value === DOC_FORM.OFFICIAL ? 'outbound' : 'internal',
          facilityId: authStore.activeFacilityId,
          categoryCode: selectedCategoryCode.value,
          categoryName: selectedCategoryName.value,
          orgName: settingsStore.orgName
        })
        existingDraftNo.value = numbering.draftNo   // 문서에 붙었다 — 이후 재시도·분류 잠금·확인 창이 이 번호를 쓴다
        expectedNo.value = numbering.draftNo
      } catch (e) {
        // 채번 실패의 원인은 대개 분류·시설명 설정에 있다 — SAVE_FAIL_MSG 로 덮으면 무엇을 고쳐야 할지 알 수 없다.
        saveError.value = e.code === 'permission-denied'
          ? '문서번호를 받지 못했어요. 잠시 후 다시 상신해 주세요. (번호는 소비되지 않았어요)'
          : (e.message || '문서번호를 만들지 못했어요. 잠시 후 다시 시도해 주세요.')
        showConfirm.value = false
        return
      }
    }
    const draftNo = existingDraftNo.value
    // 배치 ⑤ + R081 — 붙임 업로드는 채번 뒤·상신 쓰기 앞. 실패하면 여기서 멈춘다 (문서는 작성중 그대로).
    // 보고 서식은 붙임 대신 PDF 사본(snapshot)을 쓰므로 제외.
    let attachmentPatch = null
    if (docForm.value !== DOC_FORM.REPORT) {
      try {
        attachmentPatch = await uploadPendingAttachments(draftNo)
      } catch (e) {
        // 모달을 닫지 않는다 — 오류를 모달 안에 보여주고 [상신하기] 재시도를 유도한다
        // (번호는 이미 문서에 예약돼 재시도·이어쓰기에도 같은 번호다 — ER-032). 닫으면 페이지 배너(saveError)가 이어받는다.
        uploadError.value = e.message
        saveError.value = e.message
        uploadProgress.value = ''
        uploadPercent.value = 0
        return
      }
    }
    const patch = {
      status: INTERNAL_STATUS.IN_REVIEW,
      draftNo,
      // reviewRequestedAt 이 없으면 결재자 화면(내 문서함·문서 상세)이 결재 대상으로 인식하지 못한다
      reviewRequestedAt: new Date(),
      // saveDraft() 가 원본 결재선을 쓴 뒤 자동생략이 적용된 결재선으로 덮어쓴다 (C1 저장 순서 유지)
      // 기안자 본인 단계(ER-020)의 결재 시각은 **상신하는 이 순간**으로 다시 찍는다.
      // submitReviewSteps 는 화면에 미리보기를 그릴 때 계산되므로, 그대로 두면 상신보다
      // 몇 분 이른 승인 시각이 기록된다 (조직지원-4 에서 4분 앞선 기록 확인 — 대장이 앞뒤가 안 맞아 보인다).
      reviewSteps: submitReviewSteps.value.map(s => (s.isDrafterStep ? { ...s, approvedAt: new Date() } : s)),
      // T035b — 사람이 실제로 승인한 단계 수. 보안 규칙이 이 값으로 회수(결재중→작성중) 허용 여부를 판정한다
      // (규칙에서 reviewSteps 배열을 순회할 수 없어 부모 문서에 둔다).
      // 자동생략 단계는 isApproved:true 로 저장되지만 사람이 본 것이 아니므로 세지 않는다 → 새 상신은 0.
      // '내 단계부터' 반려 후 재상신은 앞 단계 승인이 보존되므로 그 개수가 된다(= 회수 불가).
      // 기안자 본인 단계(isDrafterStep)도 세지 않는다 — 사람이 새로 결재한 것이 아니므로 회수를 막으면 안 된다.
      approvedCount: submitReviewSteps.value.filter(s => s.isApproved && !isAutoSkipped(s) && !isDrafterStep(s)).length,
      // R065(F-3) — 지금 차례인 사람. 규칙이 저장된 이 값과 승인자를 대조한다 (없으면 승인이 거부된다).
      // 자동생략 단계는 isApproved:true 라 자연히 건너뛰어진다. 대결 명의는 새 상신에서 초기화.
      currentApproverEmail: submitReviewSteps.value.find(s => !s.isApproved)?.email || '',
      lastDelegatedBy: '',
      // R094 — 새 상신에는 "마지막 승인"이 없다. 옛 화면이 반려하며 남긴 값이 있으면 재상신 뒤 취소 버튼이 살아난다
      lastApprovedBy: '',
      lastApprovedStepIndex: null,
      submittedAt: new Date(),
      updatedAt: new Date()
    }
    // R089 결재 색인 — 기안자 본인 단계(결재권자 기안)는 여기서 이미 결재한 것으로 들어간다
    Object.assign(patch, approvalIndexOf(patch))
    // 분리된 번호 칸(docNoCategory·docNoSeq·docNoYear)은 예약 때 이미 문서에 있다 — 여기서 쓰지 않는다(규칙이 변경을 거부).
    // 보고 서식은 상신 쓰기에 hasSnapshot 이 같이 들어가야 규칙이 통과한다
    if (requiresSnapshot(docForm.value)) patch.hasSnapshot = true
    // 배치 ⑤ — 업로드된 붙임 기록(attachments·attachmentCount·driveCategory·driveSubFolderId)
    if (attachmentPatch) Object.assign(patch, attachmentPatch)
    await updateDoc(doc(db, 'documents', docId.value), patch)
    // ER-020 — 결재할 단계가 남지 않았으면(기안자가 그 결재선의 마지막 결재권자) 서버에 완결을 요청한다.
    // 규칙은 기안자의 자가 결재를 계속 막는다 — 서버가 시설 결재선 설정을 읽어 본인이 정말
    // 마지막 결재권자인지, 문서 결재선이 설정과 같은지 확인한 뒤에만 완결로 넘긴다.
    // 실패해도 상신 자체는 이미 저장됐다 — 문구로 알리고 멈추지 않는다.
    selfCompleteNotice.value = ''
    if (noApproverLeft.value) {
      try {
        await selfCompleteViaFunction({ facilityId: authStore.activeFacilityId, docId: docId.value })
        selfCompleteNotice.value = '결재선에 위 단계가 없어 이 문서는 상신과 동시에 완결 처리했어요.'
      } catch (e) {
        console.error('자가 완결 실패', e)
        selfCompleteNotice.value = `상신은 됐지만 자동 완결에 실패했어요 — ${e?.message || '잠시 후 다시 시도해 주세요.'} 문서 상세에서 상태를 확인해 주세요.`
      }
    }
    submittedNo.value = draftNo
    clearLocalDraft()   // 상신됐으니 자동 보관본은 더 이상 필요 없다
    showConfirm.value = false
    // 상신은 이미 저장됐다 — 알림은 기다리지 않는다 (발송 실패가 상신을 실패로 만들면 안 된다)
    notifySubmitToSlack(draftNo)
  } catch (e) {
    saveError.value = SAVE_FAIL_MSG
    showConfirm.value = false
  } finally {
    submitting.value = false
  }
}

const resetForNew = () => {
  clearLocalDraft()
  submittedNo.value = ''
  selfCompleteNotice.value = ''
  docId.value = ''
  form.value = { title: '' }
  formKey.value++   // 편집기를 빈 상태로 재마운트
  docForm.value = DOC_FORM.DRAFT
  savedAt.value = ''
  saveError.value = ''
  contentFailed.value = false
  existingDraftNo.value = ''
  existingAttachments.value = []
  shareNotice.value = ''
  removeNotice.value = ''
  rejectInfo.value = null
  isRestoredDoc.value = false
  // 직전 문서의 공개구분이 새 기안에 승계되면 안 된다 — 기본값으로 되돌린다
  // (시설 기본값은 아래 load() 가 다시 얹는다. 여기서 '공개'로 먼저 씻는 이유:
  //  시설 기본값이 비어 있으면 load() 가 아무것도 안 얹어 직전 값이 그대로 남기 때문)
  disclosure.value = '공개'
  disclosureReason.value = ''
  retentionTouched.value = false
  retentionCode.value = ''
  load()   // 이어쓰던 문서의 결재선이 남지 않게 시설 기본 결재선을 다시 읽는다
}

onMounted(load)
</script>
