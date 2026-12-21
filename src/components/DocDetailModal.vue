<template>
  <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-2xl flex flex-col max-h-[90vh]">
      <!-- 헤더 -->
      <div class="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 rounded-t-2xl">
        <div>
          <h3 class="font-bold text-slate-800 text-lg">{{ isEditing ? '문서 수정' : '문서 상세 정보' }}</h3>
          <p class="text-xs text-slate-500 font-mono mt-0.5">{{ docData.draftNo || docData.receiptNo }}<span v-if="docData.inboundNo" class="ml-2 font-sans font-bold text-emerald-700">{{ docData.inboundNo }}</span></p>
        </div>
        <button @click="handleClose" class="modal-close text-slate-400 hover:text-slate-600 transition p-1">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
          </svg>
        </button>
      </div>

      <!-- 본문 -->
      <div class="p-6 overflow-y-auto space-y-6 flex-1">

        <!-- ───────── 조회 모드 ───────── -->
        <template v-if="!isEditing">
          <!-- 상태 및 배정 정보 -->
          <div class="bg-blue-50/50 p-4 rounded-xl border border-blue-100 flex items-center justify-between">
            <div>
              <p class="text-xs text-blue-600 font-semibold mb-1">현재 상태</p>
              <span class="px-3 py-1 rounded-lg text-sm font-bold shadow-sm" :class="{
                'bg-slate-100 text-slate-600': docData.status === '접수대기' || docData.status === '작성중' || docData.status === '취소',
                'bg-amber-100 text-amber-700': docData.status === '배정완료',
                'bg-blue-100 text-blue-700': docData.status === '처리중' || docData.status === '검토중' || docData.status === '결재중',
                'bg-green-100 text-green-700': docData.status === '완료' || docData.status === '완결'
              }">{{ docData.status }}</span>
            </div>
            <!-- 담당자는 수신 공문 개념 — 내부문서에는 담당자가 없다 -->
            <div v-if="!isInternalDoc" class="text-right">
              <p class="text-xs text-blue-600 font-semibold mb-1">담당자</p>
              <div class="flex items-center justify-end gap-2">
                <p class="text-sm font-medium text-slate-800">{{ docData.assigneeName || '미배정' }}</p>
                <span v-if="docData.assigneeName" class="text-[10px] px-1.5 py-0.5 rounded border" :class="docData.assigneeReadAt ? 'bg-green-50 text-green-600 border-green-200' : 'bg-slate-50 text-slate-400 border-slate-200'">
                  {{ docData.assigneeReadAt ? '읽음' : '미확인' }}
                </span>
              </div>
              <p v-if="docData.assigneeReadAt" class="text-[10px] text-slate-400 mt-0.5">{{ formatDate(docData.assigneeReadAt) }}</p>
            </div>
          </div>

          <!-- 기본 정보 -->
          <div>
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>기본 정보
            </h4>
            <div class="grid grid-cols-2 gap-y-4 gap-x-6 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
              <div>
                <p class="text-xs text-slate-500 mb-1">문서 제목</p>
                <p class="text-sm font-medium text-slate-800">{{ docData.title }}</p>
              </div>
              <!-- 내부문서 전용: 기안자·기안번호·서식 -->
              <template v-if="isInternalDoc">
                <div>
                  <p class="text-xs text-slate-500 mb-1">기안자</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.drafterName || docData.drafterEmail || '-' }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">기안번호</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.draftNo || '-' }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">서식</p>
                  <p class="text-sm font-medium text-slate-800">{{ formLabel }}</p>
                </div>
                <!-- 외부발송 전용: 수신처·참조 (결재자가 어디로 나가는지 보고 결재하도록) -->
                <div v-if="isOutboundDoc" class="sm:col-span-2">
                  <p class="text-xs text-slate-500 mb-1">수신 <span v-if="(docData.refs || []).length" class="text-slate-400">/ 참조</span></p>
                  <p class="text-sm font-medium text-slate-800">
                    {{ (docData.recipients || []).join(', ') || '-' }}<span v-if="(docData.refs || []).length" class="text-slate-500 font-normal"> / (참조) {{ docData.refs.join(', ') }}</span>
                  </p>
                </div>
                <!-- 발송 방법 — 발송 뒤에는 실제 기록(sendMethod), 그 전에는 기안 때 정한 예정 방법(plannedSendMethod) -->
                <div v-if="isOutboundDoc && (docData.sendMethod || docData.plannedSendMethod)">
                  <p class="text-xs text-slate-500 mb-1">발송 방법</p>
                  <p class="text-sm font-medium text-slate-800">
                    {{ sendMethodLabel(docData.sendMethod || docData.plannedSendMethod) }}<span v-if="!docData.sendMethod" class="text-xs text-slate-400 font-normal"> (예정 — 발송 확정 때 바꿀 수 있음)</span>
                  </p>
                </div>
                <!-- 배치 ③ — 이 발송이 어느 수신 공문에 대한 회신인지 (outbound 에 저장된 스냅샷) -->
                <div v-if="isOutboundDoc && docData.replyToDocId" class="sm:col-span-2">
                  <p class="text-xs text-slate-500 mb-1">↩ 원 수신 문서 (회신 대상)</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.replyToReceiptNo || '-' }} · {{ docData.replyToTitle || '(제목 없음)' }}</p>
                </div>
              </template>
              <!-- 수신 공문 전용 칸 — 내부문서에는 값이 없어 숨긴다 -->
              <template v-else>
                <!-- 외부접수 연번 — 접수번호(폴더·ID)와 별개. 이 기능 전 문서는 없다 -->
                <div>
                  <p class="text-xs text-slate-500 mb-1">외부접수 번호</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.inboundNo || '-' }}</p>
                  <!-- R093 — 접수일시 순 재부여로 번호가 바뀐 문서는 이전 번호를 숨기지 않는다 -->
                  <p v-if="docData.inboundNoPrev" class="text-[11px] text-slate-400 mt-0.5">이전 번호: {{ docData.inboundNoPrev }} (접수일시 순 재부여)</p>
                </div>
                <!-- 문서 분류는 접수에서 더 이상 고르지 않는다 — 옛 문서에 남은 값만 보여 준다 -->
                <div v-if="docData.categoryName">
                  <p class="text-xs text-slate-500 mb-1">문서 분류</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.categoryName }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">발신 기관명</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.senderOrg || '-' }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">발신 문서번호</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.senderDocNo || '-' }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">접수자</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.receiptUserName || '-' }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">원문 접수 일시</p>
                  <p class="text-sm font-medium text-slate-800">{{ formatDate(docData.receiptDate) }}</p>
                </div>
              </template>
              <!-- 보존기간 (v2.1.62) — 만료 연도는 완결·접수 시각으로 계산한다. 관리자만 바꾼다(감사 기록에 남음) -->
              <div>
                <p class="text-xs text-slate-500 mb-1">보존기간</p>
                <p class="text-sm font-medium" :class="retentionInfo.state === 'unassigned' ? 'text-amber-600' : 'text-slate-800'">
                  {{ retentionInfo.label }}
                  <span v-if="retentionInfo.expiryYear" class="text-xs font-normal text-slate-500">· {{ retentionInfo.expiryYear }}년 말 만료</span>
                  <span v-else-if="retentionInfo.state === 'pending'" class="text-xs font-normal text-slate-400">· {{ isInternalDoc ? '완결' : '접수' }} 다음 해부터</span>
                  <button v-if="canEditRetention && !retentionEditing" type="button" @click="startRetentionEdit"
                    class="ml-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 underline underline-offset-2">변경</button>
                </p>
                <div v-if="retentionEditing" class="mt-1.5 flex items-center gap-2">
                  <div class="w-40"><RetentionSelect v-model="retentionDraft" compact :show-help="false" placeholder="고르세요" /></div>
                  <button type="button" @click="saveRetention" :disabled="isProcessing || !retentionDraft"
                    class="text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-600 text-white disabled:opacity-50">저장</button>
                  <button type="button" @click="retentionEditing = false" class="text-xs text-slate-500">취소</button>
                </div>
              </div>
              <div v-if="docData.updatedAt">
                <p class="text-xs text-slate-500 mb-1">최종 수정</p>
                <p class="text-sm font-medium text-slate-800">{{ formatDate(docData.updatedAt) }} <span class="text-xs text-slate-400">({{ docData.updatedBy || '' }})</span></p>
              </div>
            </div>

            <!-- 배치 ③ — 이 수신 공문에 대한 외부발송 회신 목록 (outbound.replyToDocId 역조회) -->
            <div v-if="!isInternalDoc && replies.length" class="mt-3">
              <p class="text-xs text-slate-500 mb-1.5">↩ 이 문서에 대한 회신 ({{ replies.length }})</p>
              <ul class="space-y-1">
                <li v-for="r in replies" :key="r.id" class="text-sm text-slate-700 flex items-center gap-2">
                  <span class="text-[11px] font-mono font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">{{ r.draftNo || '작성중' }}</span>
                  <span class="truncate">{{ r.title || '(제목 없음)' }}</span>
                  <span class="text-[11px] text-slate-400 shrink-0">{{ r.status }}</span>
                </li>
              </ul>
            </div>
          </div>

          <!-- T036b — 취소 문서 정보 (내부문서 전용). 되돌릴 수 없으므로 왜·누가·언제만 남긴다 -->
          <div v-if="isCancelledDoc">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>취소 정보
            </h4>
            <div class="bg-slate-50/50 p-4 rounded-xl border border-slate-100 space-y-3">
              <div>
                <p class="text-xs text-slate-500 mb-1">취소 사유</p>
                <p class="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">{{ docData.cancelReason || '-' }}</p>
              </div>
              <div class="grid grid-cols-2 gap-x-6">
                <div>
                  <p class="text-xs text-slate-500 mb-1">취소자</p>
                  <p class="text-sm font-medium text-slate-800">{{ docData.cancelledByName || docData.cancelledBy || '-' }}</p>
                </div>
                <div>
                  <p class="text-xs text-slate-500 mb-1">취소 일시</p>
                  <p class="text-sm font-medium text-slate-800">{{ formatDate(docData.cancelledAt) }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- 내부문서·외부발송 본문 — R080: 결재자는 필드 나열이 아니라 **실제 공문 모양**을 보고 결재한다
               (문서24 방식). R068 접수 공문 카드와 같은 서식, 데이터만 내 시설 것. -->
          <div v-if="isInternalDoc">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>공문 내용
            </h4>
            <p v-if="contentLoading" class="text-sm text-slate-500">본문을 불러오는 중입니다...</p>
            <p v-else-if="contentError" class="text-sm text-red-600 leading-relaxed">{{ contentError }}</p>
            <p v-else-if="contentMissing" class="text-sm text-amber-700 leading-relaxed">본문이 저장되지 않은 문서입니다.</p>
            <!-- 공문 서식 카드 — OfficialDocCard 단일 컴포넌트 (상신 확인 미리보기와 같은 것). ER-011 이후 서식 복제 금지.
                 내부문서 결재는 자기 시설 문서라 settingsStore 로 그린다 (superadmin 타 시설 열람 시 시설 교정은 인쇄만 한다). -->
            <OfficialDocCard v-else-if="content"
              :org="settingsStore" :is-outbound="isOutboundDoc" :title="docData.title || ''"
              :recipients="docData.recipients || []"
              :proposal-reason="content.proposalReason || ''" :body="content.body || ''" :body-format="content.bodyFormat || ''"
              :gdoc-url="content.gdocUrl || ''" :snapshot-file-name="content.snapshotFileName || ''" :snapshot-file-id="content.snapshotFileId || ''"
              :summary="content.summary || ''" :attachments="cardAttachments"
              :doc-no="docData.draftNo || ''" :issue-date="String(content.effectiveDate || '')"
              :drafter-name="docData.drafterName || ''" :drafter-email="docData.drafterEmail || ''" :review-steps="docData.reviewSteps || []" />
          </div>

          <!-- 특이사항 (비고) -->
          <div v-if="docData.note">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>특이사항 (비고)
            </h4>
            <div class="bg-slate-50/50 p-4 rounded-xl border border-slate-100">
              <p class="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{{ docData.note }}</p>
            </div>
          </div>

          <!-- 포털 직통 본문 (배치 ⑥ → R068 공문 서식) — 보낸 시설 공문의 스냅샷. 원본 content 는 격리 때문에
               읽을 수 없어 부모 문서에 실려 온다(portalBody + sender* 발신 식별). 저장 시 살균됐지만 표시 직전에 한 번 더 살균한다.
               스냅샷 없는 옛 문서는 해당 요소만 빠진 채 그려진다 (직함·직인·시행일 생략). -->
          <div v-if="docData.portalBody">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>공문 내용 <span class="text-[10px] font-normal text-slate-400">(포털 직통 수신 — 발신 시설 명의)</span>
            </h4>
            <!-- R069 — 본문이 길면 카드 안에서 스크롤 (문서24 뷰어 방식) -->
            <div class="bg-white rounded-xl border border-slate-200 shadow-sm px-6 py-6 max-h-[65vh] overflow-y-auto">
              <p class="text-center text-[19px] font-bold tracking-[0.3em] text-slate-900 break-words">{{ docData.senderOrg || '발신 기관' }}</p>
              <div class="border-t-2 border-slate-800 mt-3 mb-3"></div>
              <p class="text-[13px] text-slate-900 flex"><span class="inline-block w-14 font-bold shrink-0">수신</span><span class="break-words">{{ (docData.senderRecipients || []).join(', ') || '-' }}</span></p>
              <p class="text-[13px] text-slate-900 flex mt-1"><span class="inline-block w-14 font-bold shrink-0">제목</span><span class="break-words font-bold">{{ docData.title }}</span></p>
              <div class="border-t border-slate-300 mt-3 mb-4"></div>
              <div class="text-sm text-slate-800 leading-relaxed break-words doc-body-html" v-html="portalBodyHtml"></div>
              <!-- R069 — 붙임 목록: 본문 두 줄 아래, 마지막 항목 뒤 두 칸 띄우고 '끝.' (행정업무운영편람) -->
              <div v-if="docData.attachments && docData.attachments.length" class="mt-5">
                <AttachmentLines :list="docData.attachments" class="text-sm text-slate-800 leading-[1.9]" />
              </div>
              <!-- 발신명의 — 직인은 직함 글자 위에 겹친다 (R066 날인 관행 승계) -->
              <div class="flex justify-center mt-6 mb-1">
                <div class="relative inline-block">
                  <p class="text-[17px] font-bold tracking-[0.4em] text-slate-900">{{ (docData.senderOrg || '') + (docData.senderHeadTitle || '') }}</p>
                  <img v-if="docData.senderStampImage" :src="docData.senderStampImage" alt="직인"
                    class="absolute top-1/2 -translate-y-1/2 -right-3 h-[52px] w-[52px] object-contain opacity-90">
                </div>
              </div>
              <div class="border-t border-slate-300 mt-3 pt-1.5">
                <p class="text-[12px] text-slate-700"><span class="inline-block w-12">시행</span>{{ docData.senderDocNo || '-' }}<span v-if="portalIssueDateText"> ({{ portalIssueDateText }})</span></p>
              </div>
            </div>
          </div>

          <!-- 첨부파일 -->
          <div v-if="docData.attachments && docData.attachments.length > 0">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>첨부파일
            </h4>
            <div class="space-y-2">
              <div v-for="(file, idx) in docData.attachments" :key="idx" class="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3 border border-slate-100 hover:bg-slate-100 transition">
                <div class="flex items-center gap-3 min-w-0">
                  <span class="text-lg shrink-0">📎</span>
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-medium text-slate-800 truncate">
                      <a href="#" @click.prevent="openFolder(file)" class="hover:text-blue-600 hover:underline transition">{{ file.name }}</a>
                    </p>
                    <p class="text-[11px] text-slate-500">{{ formatFileSize(file.size) }} <span v-if="file.status === 'pending'" class="text-amber-500 ml-1">(Drive 연동 안됨)</span></p>
                  </div>
                  <a href="#" @click.prevent="openFolder(file)" class="ml-2 p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition" title="폴더 열기">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path></svg>
                  </a>
                </div>
              </div>
            </div>
          </div>

          <!-- 알림 발송 결과 (R064, 기준 16) — 푸시가 실제로 갔는지 기안자가 여기서 확인한다.
               문서에 남는 것은 건수뿐(제목·수신자 개인정보 없음). 서버(notifypush)가 기록한다. -->
          <div v-if="docData.notifyLog && docData.notifyLog.length > 0">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>알림 발송 기록 <span class="text-[10px] font-normal text-slate-400">(휴대폰 푸시)</span>
            </h4>
            <div class="bg-slate-50/50 p-4 rounded-xl border border-slate-100 space-y-1.5">
              <p v-for="(log, idx) in docData.notifyLog" :key="idx" class="text-xs text-slate-600">
                {{ formatNotifyAt(log.at) }} · {{ log.title }} —
                <span :class="log.sent > 0 ? 'text-emerald-600 font-semibold' : 'text-slate-400'">도착 {{ log.sent }}명</span><span v-if="log.off"> · 알림 꺼짐 {{ log.off }}명</span><span v-if="log.noToken"> · 기기 미등록 {{ log.noToken }}명</span><span v-if="log.failed" class="text-red-500"> · 실패 {{ log.failed }}명</span>
              </p>
              <p class="text-[10px] text-slate-400 pt-1">기기 미등록·꺼짐인 분께는 슬랙·챗 알림과 앱 문서함으로 전달됩니다.</p>
            </div>
          </div>

          <!-- 결재 검토 흐름 -->
          <div v-if="docData.reviewSteps && docData.reviewSteps.length > 0">
            <h4 class="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>결재 검토 흐름
            </h4>
            <div class="bg-slate-50/50 p-4 rounded-xl border border-slate-100 space-y-3">
              <!-- 담당자 전달 의견 표시 -->
              <div v-if="docData.assigneeComment" class="flex items-start gap-1.5 bg-indigo-50 border border-indigo-100 rounded-lg px-3 py-2">
                <span class="text-indigo-400 text-xs mt-0.5">📝</span>
                <div>
                  <p class="text-[10px] text-indigo-400 font-semibold mb-0.5">담당자 전달 의견</p>
                  <p class="text-xs text-indigo-700 leading-relaxed">{{ docData.assigneeComment }}</p>
                </div>
              </div>
              <!-- 담당자 코멘트 입력창 (검토 요청 전) -->
              <div v-if="canRequestReview">
                <p class="text-[10px] text-slate-500 font-semibold mb-1">검토자에게 전달할 의견 (선택)</p>
                <textarea v-model="reviewComment" rows="2"
                  class="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 resize-none bg-white"
                  placeholder="1차 검토자에게 전달할 내용을 입력하세요"></textarea>
              </div>
              <div v-for="(step, sIdx) in docData.reviewSteps" :key="step.level" class="space-y-2">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-3">
                    <div class="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold">{{ step.level }}</div>
                    <div>
                      <p class="text-sm font-semibold text-slate-800">{{ stepTitle(step) }} <span class="text-xs font-normal text-slate-500 ml-1">({{ (step.name || '미지정').replace(/ *\(자동생략\)/, '') }})</span>
                        <span v-if="!step.isApproved && stepUserProfiles[step.email]?.isAbsent" class="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-700">부재</span>
                      </p>
                      <p v-if="!step.isApproved && stepUserProfiles[step.email]?.isAbsent && stepUserProfiles[step.email]?.delegateName" class="text-[10px] text-orange-500">대리 결재자: {{ stepUserProfiles[step.email].delegateName }}</p>
                    </div>
                  </div>
                  <div class="text-right">
                    <div class="text-xs font-medium px-2.5 py-1 rounded-md inline-block mb-1" :class="isAutoSkipped(step) ? 'bg-amber-100 text-amber-700' : (step.isApproved ? 'bg-green-100 text-green-700' : (isStepRead(docData, step) ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'))">
                      {{ isAutoSkipped(step) ? '검토생략' : (step.isApproved ? (step.delegatedBy ? '승인 완료 (대결)' : '승인 완료') : (isStepRead(docData, step) ? '확인 중' : '대기중')) }}
                    </div>
                    <p v-if="isAutoSkipped(step)" class="text-[10px] text-amber-600">검토 단계 자동 생략됨</p>
                    <p v-else-if="step.isApproved && step.approvedAt" class="text-[10px] text-slate-400">승인: {{ formatDate(step.approvedAt) }}</p>
                    <!-- ER-025 — 지난 날짜로 처리한 결재는 그 사실을 숨기지 않는다 -->
                    <p v-if="step.backdated" class="text-[10px] text-amber-600 font-medium">소급 입력 ({{ formatDate(step.backdatedAt) }} 기록)</p>
                    <p v-else-if="isStepRead(docData, step) && step.readAt" class="text-[10px] text-slate-400">읽음: {{ formatDate(step.readAt) }}</p>
                    <!-- ER-026 — 부재 중 대리인이 연 것은 본인의 읽음과 따로 남긴다 (본인이 돌아와도 본인이 읽은 것으로 보이지 않게) -->
                    <p v-if="isStepDelegateRead(docData, step)" class="text-[10px] text-orange-500">대리 확인: {{ step.delegateReadName || step.delegateReadBy }} ({{ formatDate(step.delegateReadAt) }})</p>
                    <p v-if="step.isApproved && step.delegatedByName" class="text-[10px] text-orange-500 font-medium">대결: {{ step.delegatedByName }}</p>
                  </div>
                </div>
                <!-- 승인 완료된 코멘트 표시 -->
                <div v-if="step.isApproved && step.comment" class="ml-9 flex items-start gap-1.5 bg-white border border-slate-200 rounded-lg px-3 py-2">
                  <span class="text-slate-400 text-xs mt-0.5">💬</span>
                  <div class="flex-1">
                    <p v-if="step.delegatedByName" class="text-[10px] text-orange-500 font-semibold mb-0.5">{{ step.delegatedByName }} (대결)</p>
                    <p class="text-xs text-slate-600 leading-relaxed">{{ step.comment }}</p>
                  </div>
                  <span v-if="isNewComment(step)" class="shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">NEW</span>
                </div>
                <!-- 현재 결재자(본인 또는 대결자) 코멘트 입력창 -->
                <div v-if="sIdx === actingStepIndex && canApproveReview && !step.isApproved && !isAutoSkipped(step)" class="ml-9">
                  <p v-if="isDelegatedApproval" class="text-[10px] text-orange-600 font-semibold mb-1">🏖️ {{ (step.name || '').replace(/ *\(자동생략\)/, '') }} 님 부재 — 대리 결재(대결) 차례입니다.</p>
                  <textarea v-model="reviewComment" rows="2"
                    class="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400 resize-none bg-white"
                    placeholder="검토 의견을 남겨주세요 (선택 · 다음 검토자에게 전달됩니다)"></textarea>

                  <!-- ER-025 소급 결재일 — 시스템 오류로 그때 저장되지 못한 결재를 **실제 날짜로** 남긴다.
                       날짜는 앱이 추측하지 않는다. 결재한 본인이 진술하고, 입력한 시각과 사유가 함께 기록된다. -->
                  <!-- ER-026 — 평소에는 보이지 않는다. 관리자가 이 문서에 허용했을 때만 나타난다 -->
                  <template v-if="canUseBackdate">
                  <label class="flex items-center gap-1.5 mt-2 text-[11px] text-slate-500 cursor-pointer select-none">
                    <input type="checkbox" v-model="useBackdate" class="w-3.5 h-3.5 rounded border-slate-300 text-indigo-600">
                    실제 결재일을 직접 입력 (지난 날짜로 처리)
                    <span class="text-[10px] text-amber-600">· {{ backdateGrant.grantedByName || backdateGrant.grantedBy }} 허용</span>
                  </label>
                  <div v-if="useBackdate" class="mt-1.5 space-y-1.5 bg-amber-50/60 border border-amber-100 rounded-lg p-2.5">
                    <div class="flex items-center gap-2">
                      <span class="text-[11px] font-semibold text-amber-800 shrink-0">결재한 날</span>
                      <input type="date" v-model="backdateDay" :min="backdateMin" :max="backdateMax"
                        class="border border-amber-200 rounded-md px-2 py-1 text-[12px] bg-white focus:outline-none focus:ring-2 focus:ring-amber-400">
                    </div>
                    <input v-model.trim="backdateReason" maxlength="100"
                      class="w-full border border-amber-200 rounded-md px-2 py-1 text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      placeholder="사유 (필수) — 예: 6월에 결재했으나 시스템 오류로 저장되지 않음">
                    <p class="text-[10px] text-amber-700 leading-relaxed">
                      입력한 날짜가 결재일로 기록되고, <b>누가 언제 소급 입력했는지</b>도 함께 남습니다.
                      {{ backdateMin ? `선택 가능: ${backdateMin} ~ ${backdateMax}` : '' }}
                    </p>
                  </div>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ───────── 편집 모드 ───────── -->
        <template v-else>
          <!-- 진행 상태 + 담당자 변경 -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">진행 상태</label>
              <select v-model="editForm.status" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
                <option value="접수대기">접수대기</option>
                <option value="배정완료">배정완료</option>
                <option value="처리중">처리중</option>
                <option value="검토중">검토중</option>
                <option value="완료">완료</option>
              </select>
            </div>
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">담당자 변경</label>
              <select v-model="editForm.assigneeEmail" @change="onAssigneeChange" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
                <option value="">미배정</option>
                <option v-for="u in editableUsers" :key="u.email" :value="u.email">{{ u.name }} ({{ u.department || u.email }})</option>
              </select>
            </div>
          </div>

          <!-- 문서 제목 -->
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">문서 제목 <span class="text-red-500">*</span></label>
            <input v-model="editForm.title" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="문서 제목">
          </div>

          <!-- 발신기관 / 발신문서번호 -->
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">발신기관</label>
              <input v-model="editForm.senderOrg" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="발신 기관명">
            </div>
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">발신문서번호</label>
              <div class="flex items-center gap-1.5">
                <input v-model="editForm.senderDept" class="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="시행부서">
                <span class="text-gray-400 font-bold shrink-0">-</span>
                <input v-model="editForm.senderDocNum" class="w-20 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="번호">
              </div>
            </div>
          </div>

          <!-- 시행일자 / 분류 -->
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="text-xs font-semibold text-gray-600 block mb-1">시행일자</label>
              <input v-model="editForm.senderDocDate" type="date" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
            </div>
            <!-- 접수에서 분류를 안 고르므로 값이 있는 옛 문서에서만 고칠 수 있게 남긴다 -->
            <div v-if="editForm.category">
              <label class="text-xs font-semibold text-gray-600 block mb-1">문서 분류</label>
              <select v-model="editForm.category" @change="onCategoryChange" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
                <option value="">분류 선택</option>
                <option v-for="cat in categories" :key="cat.code" :value="cat.code">{{ cat.name }}</option>
              </select>
            </div>
          </div>

          <!-- 특이사항 -->
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-1">특이사항 (비고)</label>
            <textarea v-model="editForm.note" rows="3" class="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition" placeholder="추가 메모..."></textarea>
          </div>

          <!-- 첨부파일 관리 -->
          <div>
            <label class="text-xs font-semibold text-gray-600 block mb-2">첨부파일 관리</label>

            <!-- 기존 파일 목록 -->
            <div v-if="docData.attachments && docData.attachments.length > 0" class="mb-3 space-y-1.5">
              <p class="text-[11px] text-slate-400 mb-1">기존 파일 (삭제 표시된 파일은 저장 시 제거됩니다)</p>
              <div v-for="(file, idx) in docData.attachments" :key="idx"
                   class="flex items-center justify-between px-3 py-2 rounded-lg border transition"
                   :class="isAttachmentRemoved(idx) ? 'bg-red-50 border-red-200 opacity-60' : 'bg-gray-50 border-gray-100'">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-base shrink-0">📎</span>
                  <span class="text-xs text-slate-700 truncate" :class="isAttachmentRemoved(idx) ? 'line-through text-red-400' : ''">{{ file.name }}</span>
                  <span class="text-[10px] text-slate-400 shrink-0">{{ formatFileSize(file.size) }}</span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0 ml-2">
                  <span v-if="isAttachmentRemoved(idx)" class="text-[10px] text-red-500 font-semibold">삭제 예정</span>
                  <button v-if="!isAttachmentRemoved(idx)" @click="markAttachmentRemoved(idx)"
                          class="text-[11px] font-semibold text-red-500 hover:text-red-700 transition underline underline-offset-1">삭제</button>
                  <button v-else @click="unmarkAttachmentRemoved(idx)"
                          class="text-[11px] font-semibold text-slate-500 hover:text-slate-700 transition underline underline-offset-1">복구</button>
                </div>
              </div>
            </div>

            <!-- 새 파일 추가 드롭존 -->
            <div
              @click="$refs.editFileInput.click()"
              @dragover.prevent="isDragOver = true"
              @dragleave.prevent="isDragOver = false"
              @drop.prevent="handleEditDrop"
              class="border-2 border-dashed rounded-xl px-4 py-5 text-center cursor-pointer transition-all"
              :class="isDragOver ? 'border-blue-400 bg-blue-50' : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'">
              <p class="text-sm text-gray-500">파일을 드래그하거나 <span class="text-blue-600 font-semibold">클릭하여 추가</span></p>
              <p class="text-[11px] text-gray-400 mt-1">{{ UPLOAD_LIMIT_LABEL }}</p>
            </div>
            <input ref="editFileInput" type="file" multiple class="hidden" @change="handleEditFileSelect">

            <!-- 추가된 신규 파일 -->
            <div v-if="newFiles.length > 0" class="mt-2 space-y-1.5">
              <p class="text-[11px] text-slate-400">추가할 파일 <span v-if="newFiles.length > 1">— 기존 파일 뒤에 이 순서대로 붙습니다 (▲▼로 순서 변경)</span></p>
              <div v-for="(file, idx) in newFiles" :key="idx" class="flex items-center justify-between pl-1 pr-3 py-1 bg-blue-50 border border-blue-100 rounded-lg">
                <div class="flex items-center gap-2 min-w-0">
                  <!-- R091 — 한꺼번에 넣은 파일은 윈도우가 이름순으로 넘긴다. 여기서 순서를 맞춘다 -->
                  <OrderButtons v-if="newFiles.length > 1" :index="idx" :total="newFiles.length" @move="d => newFiles = moveItem(newFiles, idx, d)" />
                  <span class="text-base shrink-0">📄</span>
                  <span class="text-xs text-slate-700 truncate">{{ file.name }}</span>
                  <span class="text-[10px] text-slate-400 shrink-0">{{ formatFileSize(file.size) }}</span>
                </div>
                <button @click="removeNewFile(idx)" class="text-[11px] font-semibold text-red-400 hover:text-red-600 transition shrink-0 ml-2">제거</button>
              </div>
            </div>

            <p v-if="!settingsStore.driveConnectedAt && newFiles.length > 0" class="text-[11px] text-amber-600 mt-2">
              ⚠️ 드라이브 미연결 — 파일 정보만 기록되고 업로드는 되지 않습니다. 관리자에게 [설정 > 드라이브 연결]을 요청하세요.
            </p>

            <!-- R087 — 첨부 업로드 진행 표시 (접수 화면·상신 모달과 같은 모양).
                 스캔 PDF는 수십 초가 걸려 표시가 없으면 멈춘 것처럼 보인다 -->
            <div v-if="uploadProgress" class="bg-orange-50 rounded-xl p-4 border border-orange-200 mt-3">
              <div class="flex items-center gap-3">
                <svg class="w-5 h-5 text-orange-500 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                <div class="flex-1">
                  <p class="text-xs text-orange-800 font-semibold">{{ uploadProgress }}</p>
                  <div class="w-full bg-orange-200 rounded-full h-1.5 mt-1.5">
                    <div class="bg-orange-500 h-1.5 rounded-full transition-all" :style="{ width: uploadPercent + '%' }"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- 결재 검토 흐름 (편집 불가) -->
          <div v-if="docData.reviewSteps && docData.reviewSteps.length > 0">
            <h4 class="text-xs font-semibold text-slate-400 mb-2">결재 검토 흐름 (수정 불가)</h4>
            <div class="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2">
              <div v-for="step in docData.reviewSteps" :key="step.level" class="flex items-center justify-between">
                <p class="text-xs text-slate-600">{{ stepTitle(step) }} <span class="text-slate-400">({{ (step.name || '미지정').replace(/ *\(자동생략\)/, '') }})</span></p>
                <span class="text-[10px] px-2 py-0.5 rounded font-medium" :class="isAutoSkipped(step) ? 'bg-amber-100 text-amber-700' : (step.isApproved ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500')">
                  {{ isAutoSkipped(step) ? '검토생략' : (step.isApproved ? '승인' : '대기') }}
                </span>
              </div>
            </div>
          </div>
        </template>

      </div>

      <!-- 반려 입력 — 스크롤 영역 밖에 두어 반려 버튼을 누르면 바로 보이게 한다 -->
      <div v-if="isRejecting" class="px-6 py-4 border-t border-red-100 bg-red-50/50 space-y-3">
        <div>
          <p class="text-xs font-bold text-red-700 mb-1">반려 사유 <span class="text-red-500">*</span></p>
          <textarea v-model="rejectReason" rows="2"
            class="w-full border border-red-200 rounded-lg px-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 resize-none bg-white"
            :placeholder="isApprovalDocForReject ? '기안자가 무엇을 고쳐야 하는지 적어주세요 (필수)' : '담당자가 무엇을 다시 봐야 하는지 적어주세요 (필수)'"></textarea>
        </div>
        <div>
          <p class="text-xs font-bold text-red-700 mb-1">어디부터 다시 결재할까요? <span class="text-red-500">*</span></p>
          <label class="flex items-start gap-2 text-xs text-slate-700 py-1 cursor-pointer">
            <input type="radio" :value="false" v-model="rejectFromMyStep" class="mt-0.5 accent-red-600">
            <span><b>처음부터</b> — 결재선 1단계부터 다시 결재합니다</span>
          </label>
          <label class="flex items-start gap-2 text-xs text-slate-700 py-1 cursor-pointer">
            <input type="radio" :value="true" v-model="rejectFromMyStep" class="mt-0.5 accent-red-600">
            <span><b>내 단계부터</b> — 내 앞 단계의 승인 기록은 그대로 두고 내 단계부터 다시 결재합니다</span>
          </label>
        </div>
        <div class="flex justify-end gap-2">
          <button @click="cancelReject" class="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition">취소</button>
          <button @click="rejectDoc" :disabled="isProcessing" class="bg-white border border-red-300 text-red-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-red-50 transition disabled:opacity-50">
            {{ isProcessing ? '처리중...' : '반려하기' }}
          </button>
        </div>
      </div>

      <!-- T036b — 취소 사유 입력 (내부문서 전용). 반려 입력과 같은 자리·같은 마크업 -->
      <div v-if="isCancelling" class="px-6 py-4 border-t border-red-100 bg-red-50/50 space-y-3">
        <div>
          <p class="text-xs font-bold text-red-700 mb-1">취소 사유 <span class="text-red-500">*</span></p>
          <textarea v-model="cancelReason" rows="2"
            class="w-full border border-red-200 rounded-lg px-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 resize-none bg-white"
            placeholder="이 문서를 왜 쓰지 않기로 했는지 적어주세요 (필수 · 감사 기록으로 남습니다)"></textarea>
        </div>
        <div class="flex justify-end gap-2">
          <button @click="cancelCancel" class="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition">닫기</button>
          <button @click="cancelDoc" :disabled="isProcessing" class="bg-white border border-red-300 text-red-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-red-50 transition disabled:opacity-50">
            {{ isProcessing ? '처리중...' : '문서 취소하기' }}
          </button>
        </div>
      </div>

      <!-- 처리 기록 (ER-022) — 누가 언제 무엇을 시도했고 성공했는지 실패했는지.
           실패한 시도가 남는 것이 이 화면의 핵심이다 ("눌렀는데 안 되어 있다"를 확인할 유일한 근거). -->
      <div v-if="!isEditing" class="px-6 pb-5">
        <!-- ER-026 소급 결재 허용 — 관리자만. 문서 하나씩, 사유를 적어야 켜진다. 켜고 끈 사실은 처리 기록에 남는다. -->
        <div v-if="isAdminRole && !isDocClosed && docData.reviewSteps?.length" class="mb-2 text-[12px]">
          <div v-if="backdateGrant?.active" class="flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
            <span class="text-amber-800 font-semibold">소급 결재 허용 중</span>
            <span class="text-amber-700 break-all">{{ backdateGrant.reason }} ({{ backdateGrant.grantedByName || backdateGrant.grantedBy }})</span>
            <button @click="saveBackdateGrant(false)" :disabled="isProcessing" class="ml-auto text-slate-500 hover:text-slate-800 underline">허용 해제</button>
          </div>
          <template v-else>
            <button v-if="!showGrantForm" @click="showGrantForm = true" class="font-semibold text-slate-500 hover:text-slate-800 transition">▸ 소급 결재 허용 (관리자)</button>
            <div v-else class="space-y-1.5 bg-amber-50/60 border border-amber-100 rounded-lg p-2.5">
              <p class="text-[11px] text-amber-800 leading-relaxed">시스템 오류로 그때 저장되지 못한 결재를 실제 날짜로 남겨야 할 때만 켜세요. 이 문서의 결재자에게만 날짜 입력란이 나타납니다.</p>
              <input v-model.trim="grantReason" maxlength="100" placeholder="허용 사유 (필수) — 예: 6월 결재가 저장 오류로 누락"
                class="w-full border border-amber-200 rounded-md px-2 py-1 text-[12px] bg-white focus:outline-none focus:ring-2 focus:ring-amber-400">
              <div class="flex gap-2 justify-end">
                <button @click="showGrantForm = false; grantReason = ''" class="px-3 py-1 text-[12px] text-slate-500">취소</button>
                <button @click="saveBackdateGrant(true)" :disabled="isProcessing" class="px-3 py-1 text-[12px] font-semibold rounded-md bg-amber-600 text-white disabled:opacity-50">허용</button>
              </div>
            </div>
          </template>
        </div>
        <button @click="toggleAuditLog" class="text-[12px] font-semibold text-slate-500 hover:text-slate-800 transition">
          {{ showAuditLog ? '▾' : '▸' }} 처리 기록{{ auditRows.length ? ` (${auditRows.length})` : '' }}
        </button>
        <div v-if="showAuditLog" class="mt-2 border border-slate-100 rounded-xl divide-y divide-slate-50 bg-slate-50/40">
          <p v-if="auditLoading" class="px-3 py-3 text-[12px] text-slate-400">불러오는 중…</p>
          <p v-else-if="auditError" class="px-3 py-3 text-[12px] text-red-600">
            처리 기록을 불러오지 못했습니다 ({{ auditError }}). 잠시 뒤 다시 펼쳐 주세요.
          </p>
          <p v-else-if="auditRows.length === 0" class="px-3 py-3 text-[12px] text-slate-400">
            아직 남은 처리 기록이 없습니다. 검토 요청·승인·반려·회수는 2026-09-16부터, 결재 차례의 열람은 2026-09-28부터 남습니다.
          </p>
          <div v-for="r in auditRows" :key="r.id" class="px-3 py-2 flex items-start gap-2">
            <span class="text-[11px] font-bold px-1.5 py-0.5 rounded-md shrink-0"
              :class="r.result === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                : (r.result === 'denied' ? 'bg-red-50 text-red-700 border border-red-100'
                : 'bg-amber-50 text-amber-700 border border-amber-100')">
              {{ r.result === 'ok' ? '성공' : (r.result === 'denied' ? '거부' : '실패') }}
            </span>
            <div class="min-w-0">
              <p class="text-[12px] text-slate-800 break-words">{{ auditLine(r) }}</p>
              <p class="text-[11px] text-slate-400">{{ formatAuditAt(r.at) }}<span v-if="r.message"> · {{ r.message }}</span></p>
            </div>
          </div>
        </div>
      </div>

      <!-- 푸터 -->
      <div class="modal-footer px-6 py-4 border-t border-slate-100 bg-slate-50/50 rounded-b-2xl flex justify-between items-center gap-2">
        <div class="flex gap-2 flex-wrap">
          <!-- 조회 모드 액션 -->
          <template v-if="!isEditing">
            <button v-if="canRequestReview" @click="requestReview" :disabled="isProcessing" class="bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition shadow-sm disabled:opacity-50">
              {{ isProcessing ? '처리중...' : '검토 요청' }}
            </button>
            <button v-if="canComplete" @click="completeDoc" :disabled="isProcessing" class="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-emerald-700 transition shadow-sm disabled:opacity-50">
              {{ isProcessing ? '처리중...' : '처리 완료' }}
            </button>
            <button v-if="canApproveReview" @click="approveReview(actingStepIndex)" :disabled="isProcessing" class="text-white px-4 py-2 rounded-xl text-sm font-semibold transition shadow-sm disabled:opacity-50" :class="isDelegatedApproval ? 'bg-orange-500 hover:bg-orange-600' : 'bg-emerald-600 hover:bg-emerald-700'">
              {{ isProcessing ? '처리중...' : (isDelegatedApproval ? '대결 승인' : '검토 승인') }}
            </button>
            <!-- 반려 — 승인보다 낮은 위계(외곽선).
                 내부·외부발송은 기안자에게(작성중), 수신 공문은 담당자에게(처리중) 되돌린다. -->
            <button v-if="canReject && !isRejecting" @click="startReject" :disabled="isProcessing" class="bg-white border border-red-300 text-red-600 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-red-50 transition shadow-sm disabled:opacity-50">
              반려
            </button>
            <!-- R094 — 승인 취소. 다음 결재자가 승인하기 전, 내가 마지막으로 누른 승인만. 되돌리는 동작이라 가장 낮은 위계(외곽선·회색) -->
            <button v-if="canCancelApproval" @click="cancelApproval" :disabled="isProcessing" title="다음 결재자가 승인하기 전까지 내 승인을 되돌립니다" class="bg-white border border-slate-300 text-slate-600 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition shadow-sm disabled:opacity-50">
              {{ isProcessing ? '처리중...' : '승인 취소' }}
            </button>
            <!-- T035b — 상신 회수는 내부문서 기안자 전용. 되돌리는 동작이라 낮은 위계(외곽선) -->
            <button v-if="canRecall" @click="recallDoc" :disabled="isProcessing" class="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition shadow-sm disabled:opacity-50">
              {{ isProcessing ? '처리중...' : '회수' }}
            </button>
            <!-- T036b — 문서 취소는 내부문서 기안자 전용. 삭제가 아니라 표시이므로 낮은 위계(외곽선) -->
            <button v-if="canCancelInternal && !isCancelling" @click="startCancel" :disabled="isProcessing" class="bg-white border border-red-300 text-red-600 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-red-50 transition shadow-sm disabled:opacity-50">
              취소
            </button>
            <!-- T021 — 완결 내부문서 인쇄 (결재자·일시·대결이 함께 나오는 인쇄 뷰로 이동) -->
            <button v-if="canPrint" @click="openPrintView" class="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition shadow-sm">
              인쇄
            </button>
            <!-- 발송 확정이 [인쇄] 뒤에 숨어 있어 찾기 어려웠다.
                 여기서 바로 발송 화면(미리보기 + 발송 방식 선택)을 연다. 확정 전 눈으로 확인하는 절차(R059)는 그대로다. -->
            <button v-if="canConfirmSend" @click="openSendView" class="bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition shadow-sm">
              📮 발송 확정
            </button>
            <!-- 배치 ③ — 수신 공문에 대한 외부발송 회신 작성 (기안 화면으로 이동, 원 문서와 연결) -->
            <button v-if="canReply" @click="startReplyDraft" class="bg-white border border-indigo-300 text-indigo-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-indigo-50 transition shadow-sm">
              ✉ 회신 작성
            </button>
            <!-- 배치 ④ — 외부발송 사후관리 (반송·재발송·취소). 발송 상태에 따라 노출 -->
            <button v-if="canMarkReturned" @click="markReturned" :disabled="isProcessing" class="bg-white border border-amber-300 text-amber-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-amber-50 transition shadow-sm disabled:opacity-50">
              반송 처리
            </button>
            <button v-if="canResend" @click="resendOutbound" :disabled="isProcessing" class="bg-indigo-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition shadow-sm disabled:opacity-50">
              재발송
            </button>
            <button v-if="canCancelOutbound" @click="cancelOutbound" :disabled="isProcessing" class="bg-white border border-red-300 text-red-600 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-red-50 transition shadow-sm disabled:opacity-50">
              발송 취소
            </button>
            <!-- 관리자/접수자 전용 -->
            <template v-if="isAdminOrReceiver">
              <!-- 내부문서는 이 편집 폼(수신 공문 전용)으로 고칠 수 없다 — 수정은 기안 화면의 몫 (T022) -->
              <button v-if="!isInternalDoc" @click="startEditing" class="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 transition shadow-sm">
                수정
              </button>
              <button v-if="canDeleteDoc" @click="handleDeleteDoc" :disabled="isDeleting" class="bg-red-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-red-700 transition shadow-sm disabled:opacity-50">
                {{ isDeleting ? '삭제 중...' : '삭제' }}
              </button>
            </template>
          </template>

          <!-- 편집 모드 액션 -->
          <template v-else>
            <button @click="saveEdit" :disabled="isSaving" class="bg-blue-600 text-white px-5 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 transition shadow-sm disabled:opacity-50">
              {{ isSaving ? '저장 중...' : '저장하기' }}
            </button>
            <button @click="cancelEditing" class="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition">
              취소
            </button>
          </template>
        </div>

        <button v-if="!isEditing" @click="handleClose" class="bg-white border border-slate-300 text-slate-700 px-5 py-2 rounded-xl text-sm font-semibold hover:bg-slate-50 transition shadow-sm shrink-0">
          닫기
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../store/auth'
import { useSettingsStore } from '../store/settings'
import { getAppLink } from '../utils/slack'
import { sendNotify, sendPush, mention, pushBody, docLink } from '../utils/notify'
import { writeAuditLog, readAuditLog, auditLine, AUDIT_ACTION } from '../utils/auditLog'
import { db } from '../firebase/config'
import { doc, updateDoc, setDoc, deleteDoc as firestoreDeleteDoc, getDoc, getDocs, collection, query, where, runTransaction } from 'firebase/firestore'
import { isAutoSkipped, hasUnreadComment, unreadCommentSteps, toMillis, isEffectivelyAbsent, stepTitle, appendEndMarkHtml, stepLabel, isStepRead, isStepDelegateRead, CLOSED_STATUSES, approvalIndexOf, turnEmailOf, canCancelApprovalOf, buildCancelApprovalUpdates } from '../utils/docUtils'
import { isInternal, isOutbound, isApprovalDoc, DOC_TYPE, INTERNAL_STATUS, DOC_FORM_LABEL, SEND_METHODS, sendMethodLabel, docKindLabel } from '../utils/docTypes'
import { sanitizeHtml } from '../utils/sanitizeHtml'
import { settingsDocRef } from '../utils/facility'
import OfficialDocCard from './OfficialDocCard.vue'
import AttachmentLines from './AttachmentLines.vue'
import RetentionSelect from './RetentionSelect.vue'
import { docRetention, retentionLabel, isRetentionCode } from '../utils/retention'
import OrderButtons from './OrderButtons.vue'
import { moveItem } from '../utils/listOrder'
import { useDialog } from '../composables/useDialog'
import { uploadViaFunction, deleteViaFunction } from '../utils/driveUpload'
import { splitBySize, UPLOAD_LIMIT_LABEL } from '../utils/uploadLimit'

const { showAlert, showConfirm, showPrompt } = useDialog()

const authStore = useAuthStore()
const settingsStore = useSettingsStore()
const router = useRouter()
const currentUserEmail = computed(() => authStore.user?.email)

const isAdminOrReceiver = computed(() => ['admin', 'superadmin', 'receiver'].includes(authStore.profile?.role) || authStore.profile?.canReceive === true)


const props = defineProps({
  show: Boolean,
  docData: {
    type: Object,
    default: () => ({})
  }
})

const emit = defineEmits(['close', 'updated', 'deleted'])

// ── 검토 코멘트 ──
const reviewComment = ref('')

// ── 반려 입력 상태 (내부문서 전용) — 처리는 아래 rejectDoc() ──
const isRejecting = ref(false)
const rejectReason = ref('')
// 기본값은 '처음부터' (ARB-001)
const rejectFromMyStep = ref(false)

// ── 취소 입력 상태 (내부문서 전용, T036b) — 처리는 아래 cancelDoc() ──
const isCancelling = ref(false)
const cancelReason = ref('')

// ── 편집 상태 ──
const isEditing = ref(false)
const isSaving = ref(false)
const isDeleting = ref(false)
const isDragOver = ref(false)
const editForm = ref({})
const categories = ref([])
const editableUsers = ref([])
const newFiles = ref([])
// R087 — 첨부 업로드 진행 표시 (저장 중 몇 번째 파일인지). 실패는 기존 알림창이 이미 알려 준다
const uploadProgress = ref('')
const uploadPercent = ref(0)
const removedAttachmentIndices = ref([])
const editFileInput = ref(null)

// 모달을 열 때 "아직 안 본 코멘트" 단계를 스냅샷으로 잡아 둔다 — 열람 중 바로 읽음 처리돼도 NEW 표시는 유지.
// 판정은 docUtils.unreadCommentSteps(보는 사람 기준 — 내가 쓴 코멘트는 제외).
const newCommentKeys = ref(new Set())
const commentKey = (s) => `${s.email}|${toMillis(s.approvedAt)}`
const isNewComment = (step) => newCommentKeys.value.has(commentKey(step))

// ── 대결(부재 시 대리 결재): 검토자 프로필(부재·대리인) 맵 ──
const stepUserProfiles = ref({})
const loadStepUserProfiles = async () => {
  const emails = (props.docData.reviewSteps || []).map(s => s.email).filter(Boolean)
  if (emails.length === 0) { stepUserProfiles.value = {}; return }
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
    const map = {}
    snap.docs.forEach(d => {
      const u = d.data()
      if (u.email && emails.includes(u.email)) {
        map[u.email] = {
          name: u.name,
          isAbsent: isEffectivelyAbsent(u),
          delegateEmail: u.delegateEmail || '',
          delegateName: u.delegateName || ''
        }
      }
    })
    stepUserProfiles.value = map
  } catch (e) { stepUserProfiles.value = {} }
}

// ── T016-b: 내부문서 본문 (documents/{docId}/content/main) ──
// 수신 공문에는 본문 서브컬렉션이 없으므로 읽지 않는다 (불필요한 읽기 = 요금).
// v2.1 — 외부발송(outbound)도 내부문서와 같은 결재 화면·경로를 탄다 (isApprovalDoc 공용 판정).
// 변수명은 유지한다: 이 파일 안 30여 분기가 이 하나를 본다.
const isInternalDoc = computed(() => isApprovalDoc(props.docData))
const isOutboundDoc = computed(() => isOutbound(props.docData))
const formLabel = computed(() => DOC_FORM_LABEL[props.docData.docForm] || '-')
const content = ref(null)

// R080 — 결재 화면 공문 카드 재료. 붙임 정본은 부모 문서(외부발송 — R069 교훈), 없으면 content(내부 기안).
// 카드 렌더 자체는 OfficialDocCard 가 맡는다 (본문 살균·끝.·발신명의·기관정보 전부 그 안에서).
const cardAttachments = computed(() =>
  (props.docData.attachments?.length ? props.docData.attachments : (content.value?.attachments || [])))

// 알림 발송 기록의 시각 — 'ISO 문자열'을 짧은 한국식으로 (R064)
const formatNotifyAt = (iso) => {
  try {
    const d = new Date(iso)
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch { return '' }
}

// 포털 수신 공문의 시행일 — 공문 서식대로 '2026. 8. 23.' (저장값은 YYYY-MM-DD 문자열, R068)
const portalIssueDateText = computed(() => {
  const raw = props.docData?.senderIssueDate
  if (!raw) return ''
  const [y, m, d] = String(raw).split('-')
  return y && m && d ? `${y}. ${Number(m)}. ${Number(d)}.` : raw
})
// R069 — 공문 카드 본문: 붙임이 있으면 '끝.'은 붙임 마지막 줄에, 없으면 본문 끝에 (Print와 같은 규칙)
const portalBodyHtml = computed(() => {
  const html = sanitizeHtml(props.docData?.portalBody || '')
  return (props.docData?.attachments?.length) ? html : appendEndMarkHtml(html)
})
const contentLoading = ref(false)
const contentError = ref('')
const contentMissing = ref(false)

const loadInternalContent = async () => {
  content.value = null
  contentError.value = ''
  contentMissing.value = false
  if (!isInternalDoc.value || !props.docData.id) return
  contentLoading.value = true
  try {
    const snap = await getDoc(doc(db, 'documents', props.docData.id, 'content', 'main'))
    // C3 — 부모는 저장됐지만 본문 저장이 실패한 문서가 실제로 있을 수 있다
    if (snap.exists()) content.value = snap.data()
    else contentMissing.value = true
  } catch (e) {
    contentError.value = '본문을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  } finally {
    contentLoading.value = false
  }
}

// 회신 추적 (배치 ③) — 이 수신 공문에 대한 외부발송 회신 목록. outbound.replyToDocId 로 역조회한다
// (원 수신 문서에는 아무것도 안 쓰므로 접수 흐름 무영향 — 링크의 단일 원천은 outbound 쪽).
const replies = ref([])
const canReply = computed(() => !isInternalDoc.value && (isAdminOrReceiver.value || isAssignee.value))
const loadReplies = async () => {
  replies.value = []
  if (isInternalDoc.value || !props.docData.id) return   // 수신 공문에서만 조회
  try {
    const snap = await getDocs(query(collection(db, 'documents'),
      where('facilityId', '==', props.docData.facilityId),
      where('docType', '==', DOC_TYPE.OUTBOUND),
      where('replyToDocId', '==', props.docData.id)))
    replies.value = snap.docs.map(d => ({ id: d.id, ...d.data() }))
  } catch (e) { /* 회신 목록은 부가 정보 — 실패해도 상세는 그대로 */ }
}
const startReplyDraft = () => {
  router.push({ name: 'Draft', query: { replyTo: props.docData.id } })
  emit('close')
}

// 모달이 열릴 때 / 열린 상태로 다른 문서로 바뀔 때 읽는다
watch(() => (props.show ? props.docData.id || '' : ''), (id) => {
  if (id) { loadInternalContent(); loadReplies(); loadBackdateGrant() }
})

watch(() => props.show, async (val) => {
  if (!val) {
    isEditing.value = false
    newFiles.value = []
    removedAttachmentIndices.value = []
    reviewComment.value = ''
    isRejecting.value = false
    showAuditLog.value = false
    auditRows.value = []
    auditError.value = ''
    auditLoaded.value = false
    backdateGrant.value = null
    grantReason.value = ''
    showGrantForm.value = false
    useBackdate.value = false
    backdateDay.value = ''
    backdateReason.value = ''
    rejectReason.value = ''
    isCancelling.value = false
    cancelReason.value = ''
    return
  }
  const unreadSteps = unreadCommentSteps(props.docData, authStore.commentViewer)
  newCommentKeys.value = new Set(unreadSteps.map(commentKey))
  // 누구든(기안자·결재자·담당자) 안 본 코멘트가 있는 문서를 열면 내 프로필에 읽음을 남긴다 → 목록·배지의 💬 가 꺼진다
  if (unreadSteps.length) authStore.markCommentRead(props.docData.id)
  loadStepUserProfiles()
  // 모달 열릴 때: 담당자=검토자인 경우 기존 문서 assigneeReadAt 소급 처리
  const userEmail = authStore.user?.email
  if (
    userEmail &&
    userEmail === props.docData.assigneeEmail &&
    !props.docData.assigneeReadAt &&
    Array.isArray(props.docData.reviewSteps) &&
    props.docData.reviewSteps.some(s => s.email === userEmail && s.isApproved)
  ) {
    try {
      const now = new Date()
      await updateDoc(doc(db, 'documents', props.docData.id), { assigneeReadAt: now })
      Object.assign(props.docData, { assigneeReadAt: now })
      emit('updated')
    } catch (e) {}
  }

  // 담당자가 미확인 검토 코멘트를 열람하면 확인 처리 (예: 원장 승인 코멘트)
  if (userEmail && userEmail === props.docData.assigneeEmail && hasUnreadComment(props.docData, authStore.commentViewer)) {
    try {
      const now = new Date()
      await updateDoc(doc(db, 'documents', props.docData.id), { assigneeCommentReadAt: now })
      Object.assign(props.docData, { assigneeCommentReadAt: now })
      emit('updated')
    } catch (e) {}
  }
})

const loadCategories = async () => {
  if (categories.value.length > 0) return
  try {
    const snap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'categories'))
    if (snap.exists() && snap.data().items) {
      categories.value = snap.data().items.filter(c => c.active)
    }
  } catch (e) {}
}

const loadEditableUsers = async () => {
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
    editableUsers.value = snap.docs.map(d => d.data())
      .filter(u => u.active && ['user', 'reviewer', 'admin'].includes(u.role))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'))
  } catch (e) {}
}

const onAssigneeChange = () => {
  const user = editableUsers.value.find(u => u.email === editForm.value.assigneeEmail)
  editForm.value.assigneeName = user ? user.name : ''
}

const startEditing = async () => {
  // R078 — 목록 로드를 기다리지 않고 편집 화면을 먼저 연다.
  // 기다리는 구조에선 네트워크가 느릴 때 [수정]이 몇 초간 무반응이라 "수정이 안 된다"로 보였다
  // (담당+접수 계정 현장 보고 — 권한은 정상, 대기가 문제). 분류·담당자 셀렉트는 로드되는 대로 채워진다.
  Promise.all([loadCategories(), loadEditableUsers()])
  const d = props.docData
  editForm.value = {
    title: d.title || '',
    senderOrg: d.senderOrg || '',
    senderDept: d.senderDept || (d.senderDocNo ? d.senderDocNo.split('-')[0] : ''),
    senderDocNum: d.senderDocNum || (d.senderDocNo ? d.senderDocNo.split('-').slice(1).join('-') : ''),
    senderDocDate: d.senderDocDate || '',
    note: d.note || '',
    category: d.category || '',
    categoryName: d.categoryName || '',
    status: d.status || '',
    assigneeEmail: d.assigneeEmail || '',
    assigneeName: d.assigneeName || ''
  }
  newFiles.value = []
  removedAttachmentIndices.value = []
  isEditing.value = true
}

const cancelEditing = () => {
  isEditing.value = false
  newFiles.value = []
  removedAttachmentIndices.value = []
}

const handleClose = () => {
  if (isEditing.value) {
    cancelEditing()
  } else {
    emit('close')
  }
}

const onCategoryChange = () => {
  const cat = categories.value.find(c => c.code === editForm.value.category)
  if (cat) editForm.value.categoryName = cat.name
}

// ── 파일 관리 ──
const handleEditFileSelect = (e) => {
  addNewFiles(Array.from(e.target.files))
  e.target.value = ''
}
const handleEditDrop = (e) => {
  isDragOver.value = false
  addNewFiles(Array.from(e.dataTransfer.files))
}
const addNewFiles = async (files) => {
  // 한도(저장소 규칙 30MB) 이상은 목록에 넣지 않고 이유를 알린다 — 올릴 때 "권한 없음"으로 실패하는 것을 미리 막는다
  const { accepted, rejected } = splitBySize(files)
  if (rejected.length > 0) await showAlert('첨부 불가', rejected.join('\n'), 'error')
  newFiles.value.push(...accepted)
}
const removeNewFile = (idx) => newFiles.value.splice(idx, 1)
const markAttachmentRemoved = (idx) => {
  if (!removedAttachmentIndices.value.includes(idx)) removedAttachmentIndices.value.push(idx)
}
const unmarkAttachmentRemoved = (idx) => {
  removedAttachmentIndices.value = removedAttachmentIndices.value.filter(i => i !== idx)
}
const isAttachmentRemoved = (idx) => removedAttachmentIndices.value.includes(idx)

// (fileToBase64 는 R067 함수 경로 전환으로 더 이상 쓰지 않아 제거 — 스크립트 전송용이었다)

const formatFileSize = (bytes) => {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

// ── 저장 ──
const saveEdit = async () => {
  if (!editForm.value.title?.trim()) {
    await showAlert('입력 오류', '문서 제목을 입력해주세요.', 'error')
    return
  }
  const confirmed = await showConfirm('수정 저장', '변경 사항을 저장하시겠습니까?')
  if (!confirmed) return

  isSaving.value = true
  try {
    const driveOn = !!settingsStore.driveConnectedAt
    const currentAttachments = [...(props.docData.attachments || [])]

    // 1. 드라이브 파일 삭제 (삭제 표시된 파일) — R067: 함수 경로 파일만 지울 수 있다.
    // 레거시(스크립트로 올린) 파일은 앱 권한 밖이라 참조를 보존하고 사용자에게 알린다 (조용한 미아 방지 — F-4 규율 계승).
    const deleteFailedIdx = new Set()
    if (driveOn) {
      for (const idx of removedAttachmentIndices.value) {
        const att = currentAttachments[idx]
        if (att?.fileId) {
          if (att.storageVia !== 'function') { deleteFailedIdx.add(idx); continue }   // 레거시 — 드라이브에서 직접
          try {
            await deleteViaFunction({ facilityId: authStore.activeFacilityId, fileId: att.fileId })
          } catch (e) { deleteFailedIdx.add(idx) }
        }
      }
    }

    // 2. 남은 파일 목록 — 삭제 성공분만 뺀다 (실패분은 참조 보존)
    const remaining = currentAttachments.filter((_, i) =>
      !removedAttachmentIndices.value.includes(i) || deleteFailedIdx.has(i))

    // 3. 새 파일 업로드 — R067 함수 경유. 문서의 드라이브 분류를 따른다 (한 문서 한 폴더 유지).
    const uploaded = []
    const totalNew = newFiles.value.length
    let doneNew = 0
    for (const file of newFiles.value) {
      if (driveOn) {
        uploadProgress.value = `첨부파일 올리는 중 (${doneNew + 1}/${totalNew}) — ${file.name}`
        uploadPercent.value = Math.round((doneNew / totalNew) * 100)
        try {
          const r = await uploadViaFunction({
            facilityId: authStore.activeFacilityId,
            docNo: props.docData.receiptNo,
            ...(props.docData.driveCategory ? { category: props.docData.driveCategory } : {}),
            file
          })
          uploaded.push({ name: r.fileName || file.name, size: file.size, mimeType: file.type, uploadedAt: new Date().toISOString(), status: 'uploaded', fileId: r.fileId, fileUrl: r.fileUrl, folderId: r.folderId, storageVia: 'function' })
        } catch (e) {
          uploaded.push({ name: file.name, size: file.size, mimeType: file.type, uploadedAt: new Date().toISOString(), status: 'failed' })
        }
        doneNew++
        uploadPercent.value = Math.round((doneNew / totalNew) * 100)
      } else {
        uploaded.push({ name: file.name, size: file.size, mimeType: file.type, uploadedAt: new Date().toISOString(), status: 'pending' })
      }
    }

    const finalAttachments = [...remaining, ...uploaded]
    const senderDocNo = [editForm.value.senderDept, editForm.value.senderDocNum].filter(Boolean).join('-')

    // 4. Firestore 업데이트
    const updates = {
      title: editForm.value.title.trim(),
      senderOrg: editForm.value.senderOrg,
      senderDept: editForm.value.senderDept,
      senderDocNum: editForm.value.senderDocNum,
      senderDocDate: editForm.value.senderDocDate || null,
      senderDocNo,
      note: editForm.value.note,
      category: editForm.value.category,
      categoryName: editForm.value.categoryName,
      status: editForm.value.status,
      assigneeEmail: editForm.value.assigneeEmail || null,
      assigneeName: editForm.value.assigneeName || null,
      attachments: finalAttachments,
      attachmentCount: finalAttachments.length,
      updatedAt: new Date(),
      updatedBy: authStore.user.email
    }
    // 담당자 변경 시 assigneeReadAt 초기화 (새 담당자가 아직 읽지 않은 것으로)
    if (editForm.value.assigneeEmail !== props.docData.assigneeEmail) {
      updates.assigneeReadAt = null
    }
    // R089 — 관리자가 상태를 손으로 바꾸면(완료↔검토중 등) 차례도 따라 바뀐다
    if (!isApprovalDoc(props.docData)) updates.currentApproverEmail = turnEmailOf({ ...props.docData, ...updates })

    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    isEditing.value = false
    newFiles.value = []
    removedAttachmentIndices.value = []
    emit('updated')
    // F-4 — 드라이브 삭제/업로드 실패를 사용자에게 정직하게 알린다 (조용히 성공으로 보이면 안 된다)
    const uploadFailed = uploaded.filter(f => f.status === 'failed').length
    if (deleteFailedIdx.size > 0 || uploadFailed > 0) {
      const parts = []
      if (deleteFailedIdx.size > 0) parts.push(`파일 ${deleteFailedIdx.size}개 삭제 실패(드라이브에 남아 있어 목록에 유지했습니다)`)
      if (uploadFailed > 0) parts.push(`파일 ${uploadFailed}개 업로드 실패`)
      await showAlert('일부 처리 실패', `저장은 됐지만 ${parts.join(', ')}. 잠시 후 다시 시도해 주세요.`, 'error')
    }

    const failedUploads = uploaded.filter(f => f.status === 'failed')
    if (failedUploads.length > 0) {
      const failedNames = failedUploads.map(f => `· ${f.name}`).join('\n')
      await showAlert('저장 완료 (첨부파일 일부 업로드 실패)', `문서 수정은 저장되었습니다.\n\n⚠️ 아래 파일은 Google Drive 업로드에 실패했습니다:\n${failedNames}\n\n다시 첨부해주세요.`, 'error')
    } else {
      await showAlert('저장 완료', '문서가 정상적으로 수정되었습니다.')
    }
  } catch (e) {
    console.error(e)
    await showAlert('저장 실패', '문서 수정에 실패했습니다. 권한이나 네트워크를 확인하세요.', 'error')
  } finally {
    isSaving.value = false
    uploadProgress.value = ''
    uploadPercent.value = 0
  }
}

// ── 삭제 ──
const handleDeleteDoc = async () => {
  const confirmed = await showConfirm('문서 삭제', `[${props.docData.receiptNo}] 문서를 영구 삭제하시겠습니까?\n\n첨부파일(Google Drive)도 함께 삭제됩니다.\n이 작업은 되돌릴 수 없습니다.`)
  if (!confirmed) return

  isDeleting.value = true
  try {
    // 드라이브 파일 삭제 (R067 — 함수 경로 파일만 가능. 레거시 파일·폴더는 앱 권한 밖이라
    // '삭제 실패'로 정직하게 흘려 아래 확인 절차를 태운다 — F-4 규율 계승: 약속과 다르면 묻는다)
    let driveDeleteFailed = false
    if (settingsStore.driveConnectedAt && props.docData.attachments?.length > 0) {
      for (const att of props.docData.attachments) {
        if (!att.fileId) continue
        if (att.storageVia !== 'function') { driveDeleteFailed = true; continue }
        try {
          await deleteViaFunction({ facilityId: authStore.activeFacilityId, fileId: att.fileId })
        } catch (e) { driveDeleteFailed = true }
      }
    } else if (props.docData.attachments?.length > 0) {
      driveDeleteFailed = true   // 미연결 상태 — 드라이브엔 손대지 못함
    }

    if (driveDeleteFailed) {
      const proceed = await showConfirm('드라이브 삭제 실패',
        '첨부파일을 드라이브에서 삭제하지 못했습니다(이미 지워졌거나 일시적 오류일 수 있습니다).\n\n그래도 문서 기록을 삭제할까요?\n삭제하면 남은 파일을 이 화면에서 추적할 수 없게 됩니다.')
      if (!proceed) { isDeleting.value = false; return }
    }

    // Firestore 문서 삭제
    await firestoreDeleteDoc(doc(db, 'documents', props.docData.id))
    emit('deleted')
    emit('close')
  } catch (e) {
    console.error(e)
    await showAlert('삭제 실패', '문서 삭제에 실패했습니다. 권한이나 네트워크를 확인하세요.', 'error')
  } finally {
    isDeleting.value = false
  }
}

// ── 기존 액션 권한 ──
const isAssignee = computed(() => currentUserEmail.value === props.docData.assigneeEmail)

const canRequestReview = computed(() => {
  if (!isAssignee.value) return false
  if (props.docData.status !== '처리중') return false
  if (props.docData.reviewRequestedAt) return false
  if (canApproveReview.value) return false
  return props.docData.reviewSteps && props.docData.reviewSteps.length > 0
})

const canComplete = computed(() => {
  if (!isAssignee.value) return false
  if (props.docData.status !== '처리중') return false
  if (props.docData.reviewRequestedAt) return false
  return !props.docData.reviewSteps || props.docData.reviewSteps.length === 0
})

const myReviewStepIndex = computed(() => {
  if (!props.docData.reviewSteps) return -1
  return props.docData.reviewSteps.findIndex(s => s.email === currentUserEmail.value)
})

// 실제로 결재를 수행할 단계 (ER-023).
// **지금 차례인 단계 하나**만 본다 — 결재는 순서대로 일어나므로 행동할 수 있는 단계는 언제나 그것뿐이다.
// 그 단계가 ①내 단계이거나 ②내가 대리인으로 지정된 부재자의 단계이면 내가 결재할 수 있다.
//
// 전에는 "내 단계가 남아 있으면 그것이 우선"이었다. 그러면 **대리인이 부재자보다 뒤에 있을 때**
// (실장 부재·대리인 국장 — 가장 흔한 형태) 화면이 국장의 자기 단계를 가리키는데, 그 단계는
// 앞의 실장 단계가 안 끝나 아직 차례가 아니다 → 승인 버튼이 사라져 문서가 멈춘다.
// 지금 차례 하나만 보면 앞뒤 어느 쪽에 있든 대결이 성립한다.
const actingStepIndex = computed(() => {
  const steps = props.docData.reviewSteps
  if (!steps) return -1
  const idx = steps.findIndex(s => !s.isApproved)   // 자동생략 단계는 isApproved:true 라 자연히 건너뛴다
  if (idx === -1) return -1
  const step = steps[idx]
  if (!step.email) return -1
  if (step.email === currentUserEmail.value) return idx
  const p = stepUserProfiles.value[step.email]
  return (p?.isAbsent && p.delegateEmail === currentUserEmail.value) ? idx : -1
})

// 대결(대리 결재) 상황인지: 결재할 단계가 있는데 그게 본인 단계가 아님
const isDelegatedApproval = computed(() =>
  actingStepIndex.value !== -1 && myReviewStepIndex.value !== actingStepIndex.value
)

const canApproveReview = computed(() => {
  // T036b — 취소된 내부문서에는 할 수 있는 일이 없다. 회수·반려를 거쳐 '작성중'이 된 문서는
  // reviewRequestedAt이 남아 있어 이 조건만으로는 결재자에게 승인 버튼이 보인다.
  // (수신 공문은 isCancelledDoc이 항상 false — 기존 동작 그대로)
  if (isCancelledDoc.value) return false
  const idx = actingStepIndex.value
  if (idx === -1) return false
  const step = props.docData.reviewSteps[idx]
  if (step.isApproved) return false
  // ER-024 — 결재가 이미 시작된 문서는 검토요청 기록이 없어도 다음 사람이 이어갈 수 있어야 한다.
  // 담당자가 [검토 요청]을 누르지 않고 자기 단계를 먼저 승인한 문서가 실제로 있다(담당자는 요청 없이도 승인 가능).
  // 그때 reviewRequestedAt 이 비어 있어 **뒤 결재자에게 버튼이 아예 안 떴다** — 문서가 그 자리에서 멈췄다.
  const reviewStarted = !!props.docData.reviewRequestedAt ||
    (props.docData.reviewSteps || []).some(s => s.isApproved && !isAutoSkipped(s))
  if (!reviewStarted && !isAssignee.value) return false
  return props.docData.reviewSteps.slice(0, idx).every(s => s.isApproved)
})

// ── 반려 ──
// 판정은 canApproveReview("지금 이 사람이 이 단계를 결재할 수 있는가")를 그대로 재사용한다.
// 내부·외부발송: 결재중 문서를 기안자에게(작성중) 되돌린다.
// 수신 공문: 검토 요청이 올라온 문서를 담당자에게(처리중) 되돌린다.
//   수신 공문에는 기안자가 없으므로 되돌아가는 곳이 다르다. 담당자가 다시 [검토 요청]을 누르면 재개된다.
const isApprovalDocForReject = computed(() => isApprovalDoc(props.docData))
const canReject = computed(() => {
  if (!canApproveReview.value) return false
  if (isApprovalDocForReject.value) return props.docData.status === INTERNAL_STATUS.IN_REVIEW
  return !!props.docData.reviewRequestedAt && ['처리중', '검토중'].includes(props.docData.status)
})

// ── 승인 취소 (R094) ──
// 반려는 "지금 차례인 사람"만 할 수 있어, 승인한 뒤 오류를 발견한 결재자(예: 국장)는 되돌릴 길이 없었다.
// 다음 결재자가 승인하기 전이라면 내 승인을 되돌려 차례를 나에게 가져온다 — 그 뒤는 기존 반려·승인 그대로.
// 판정은 docUtils.canCancelApprovalOf 하나 (규칙 firestore.rules R094 와 같은 조건). 이번 업데이트 전에 한 승인은 기록이 없어 버튼이 없다.
const canCancelApproval = computed(() => canCancelApprovalOf(props.docData, currentUserEmail.value))

// ── T035b: 회수 버튼 표시 조건 (내부문서 전용) ──
// 상신 후 결재자가 아무도 보기 전이라면 기안자가 스스로 되돌릴 수 있다 (삭제가 아니라 회수 — 문서번호 유지).
// approvedCount 가 없는 문서(이 기능 전에 상신된 문서)는 보안 규칙이 거부하므로 버튼을 숨긴다
// = 할 수 없는 일을 버튼으로 보여주지 않는다 (canDeleteDoc 과 같은 판단).
const canRecall = computed(() =>
  isInternalDoc.value &&
  props.docData.status === INTERNAL_STATUS.IN_REVIEW &&
  props.docData.drafterEmail === authStore.user?.email &&
  props.docData.approvedCount === 0
)

// ── T036b: 취소 버튼 표시 조건 (내부문서 전용) ──
// 번호(draftNo)를 받았는데 안 쓰기로 한 문서를 지우지 않고 '취소'로 남긴다.
// '결재중'에서는 바로 취소할 수 없다 — 보안 규칙이 작성중에서만 허용한다(먼저 회수해야 한다).
// draftNo 가 없는 초안은 결번이 생기지 않으므로 그냥 삭제하면 된다 = 버튼을 보이지 않는다.
// ER-032 — 상신을 누르는 순간 번호가 문서에 예약되므로, 상신이 끊긴(한 번도 결재중이 되지 않은) 초안도 여기서 취소한다.
const canCancelInternal = computed(() =>
  isInternalDoc.value &&
  props.docData.status === INTERNAL_STATUS.DRAFTING &&
  props.docData.drafterEmail === authStore.user?.email &&
  !!props.docData.draftNo
)

// 취소된 문서: 되돌릴 수 없으므로 조회 전용 (회수·취소·수정·삭제 버튼이 모두 조건에서 빠진다)
const isCancelledDoc = computed(() =>
  isInternalDoc.value && props.docData.status === INTERNAL_STATUS.CANCELLED
)

// ── T022: 삭제 버튼 표시 조건 ──
// 완결 문서는 보안 규칙이 삭제를 거부한다(superadmin도 예외 없음) — 할 수 없는 일을 버튼으로 보여주지 않는다.
// 내부문서는 삭제 자체를 이 모달에서 다루지 않는다 (확인창이 접수번호에 의존하고, 초안 삭제는 기안 화면의 몫).
// 수신 공문은 상태 체계가 다르므로('완료') 이 조건에 걸리지 않는다 = 기존 동작 그대로.
const canDeleteDoc = computed(() =>
  !isInternalDoc.value && props.docData.status !== INTERNAL_STATUS.COMPLETED
)

// ── T021: 인쇄 진입 (완결된 결재 문서) — 외부발송은 발송 후 재인쇄도 필요해 '발송완료'를 포함한다 (v2.1) ──
const canPrint = computed(() =>
  isInternalDoc.value &&
  [INTERNAL_STATUS.COMPLETED, INTERNAL_STATUS.SENT].includes(props.docData.status)
)

// 앱 안에서 이동한다 (창이 하나 더 뜨는 게 불편).
// 데스크톱 앱에서는 window.open 이 새 앱 창을 띄웠다. 인쇄 화면에는 [← 돌아가기]가 있다.
const openPrintView = () => {
  router.push({ name: 'Print', params: { id: props.docData.id } })
}

// 발송 확정 — 인쇄 화면을 열되 발송 패널을 펼친 상태로 연다.
const canConfirmSend = computed(() =>
  canManageOutbound.value && props.docData.status === INTERNAL_STATUS.COMPLETED)

const openSendView = () => {
  router.push({ name: 'Print', params: { id: props.docData.id }, query: { send: '1' } })
}

const isProcessing = ref(false)

// ── 소급 결재일 (ER-025) ──
// 시스템 오류로 그때 저장되지 못한 결재를 **실제 날짜로** 남기기 위한 입력.
// 앱이 날짜를 추정하지 않는다 — 결재한 본인이 진술하고, 진술한 시각(backdatedAt)과 사유가 함께 기록된다.
// 고를 수 있는 범위는 "앞 단계 승인일(없으면 검토요청·상신·배정일) ~ 오늘" 로 묶어 앞뒤가 뒤집히지 않게 한다.
const useBackdate = ref(false)
const backdateDay = ref('')
const backdateReason = ref('')
const dayStr = (v) => {
  const ms = toMillis(v)
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const backdateMax = computed(() => dayStr(new Date()))
const backdateMin = computed(() => {
  const steps = props.docData.reviewSteps || []
  const idx = actingStepIndex.value
  for (let i = idx - 1; i >= 0; i--) {
    if (steps[i]?.isApproved && !isAutoSkipped(steps[i]) && steps[i].approvedAt) return dayStr(steps[i].approvedAt)
  }
  return dayStr(props.docData.reviewRequestedAt) || dayStr(props.docData.submittedAt) ||
    dayStr(props.docData.assignedAt) || dayStr(props.docData.receiptDate) || ''
})

// ── 소급 결재 허용 (ER-026) ──
// 소급 입력은 오류 복구용이다. 누구에게나 보이면 "언제든 날짜를 바꿀 수 있는 앱"이 되어 대장을 믿을 수 없다.
// 그래서 관리자가 문서 하나를 골라 사유와 함께 허용해야만 그 문서의 결재자에게 입력란이 보인다.
const isAdminRole = computed(() => ['admin', 'superadmin'].includes(authStore.profile?.role))

// ── 보존기간 (v2.1.62) — 표시는 누구나, 변경은 관리자만 (규칙: 결재 유형은 맨 끝 관리자 문장, 수신은 수신 문장의 isAdmin).
//    바꾼 값은 이 창에 바로 보이도록 따로 들고(retentionSaved), 목록은 updated 로 다시 읽는다.
const retentionSaved = ref(null)
watch(() => props.docData?.id, () => { retentionSaved.value = null; retentionEditing.value = false })
const retentionInfo = computed(() => docRetention({ ...props.docData, ...(retentionSaved.value ? { retentionCode: retentionSaved.value } : {}) }))
// 포털도착(접수 전)은 접수 확정 때 정한다 — 관리자라도 여기서 먼저 정하지 않는다
const canEditRetention = computed(() => isAdminRole.value && props.docData?.status !== '포털도착')
const retentionEditing = ref(false)
const retentionDraft = ref('')
const startRetentionEdit = () => {
  retentionDraft.value = retentionInfo.value.code
  retentionEditing.value = true
}
const saveRetention = async () => {
  const before = retentionInfo.value.code
  const next = retentionDraft.value
  if (!isRetentionCode(next) || next === before) { retentionEditing.value = false; return }
  const ok = await showConfirm('보존기간 변경', `보존기간을 「${retentionLabel(before)}」에서 「${retentionLabel(next)}」(으)로 바꿉니다.\n\n바꾼 사람과 시각은 이 문서의 처리 기록에 남습니다.`, { confirmText: '변경' })
  if (!ok) return
  const email = authStore.user?.email || ''
  const name = authStore.profile?.name || ''
  isProcessing.value = true
  try {
    // 규칙(관리자 문장)은 바뀌는 칸이 retentionCode 하나일 때만 연다 — updatedAt 등 다른 칸을 함께 쓰지 않는다
    await updateDoc(doc(db, 'documents', props.docData.id), { retentionCode: next })
    writeAuditLog({ docId: props.docData.id, facilityId: props.docData.facilityId, action: AUDIT_ACTION.RETENTION_SET,
      by: email, byName: name, result: 'ok', message: `${retentionLabel(before)} → ${retentionLabel(next)}` })
    retentionSaved.value = next
    retentionEditing.value = false
    auditLoaded.value = false
    emit('updated')
  } catch (e) {
    writeAuditLog({ docId: props.docData.id, facilityId: props.docData.facilityId, action: AUDIT_ACTION.RETENTION_SET,
      by: email, byName: name, result: e?.code === 'permission-denied' ? 'denied' : 'error', errorCode: e?.code || '',
      message: `${retentionLabel(before)} → ${retentionLabel(next)}` })
    await showAlert('변경 실패', `보존기간을 바꾸지 못했습니다. (${e?.code || e?.message || e})`, 'error')
  } finally { isProcessing.value = false }
}
const isDocClosed = computed(() => CLOSED_STATUSES.includes(props.docData.status))
const backdateGrant = ref(null)
const grantReason = ref('')
const showGrantForm = ref(false)
const canUseBackdate = computed(() => !!backdateGrant.value?.active)
const loadBackdateGrant = async () => {
  backdateGrant.value = null
  if (!props.docData.id || !props.docData.reviewSteps?.length || isDocClosed.value) return
  // 결재에 관여할 수 있는 역할만 확인한다 (읽기 1회 — 일반 직원은 읽지 않는다)
  if (!['reviewer', 'admin', 'superadmin'].includes(authStore.profile?.role)) return
  try {
    const snap = await getDoc(doc(db, 'backdateGrants', props.docData.id))
    backdateGrant.value = snap.exists() ? snap.data() : null
  } catch (e) { console.warn('소급 허용 확인 실패:', e?.code || e) }
}
const saveBackdateGrant = async (active) => {
  if (active && !grantReason.value) { await showAlert('사유 필요', '허용하는 사유를 적어 주세요. 처리 기록에 그대로 남습니다.', 'error'); return }
  if (!active && !(await showConfirm('소급 결재 허용 해제', '이 문서의 결재자에게서 날짜 입력란을 거둡니다. 계속할까요?'))) return
  const email = authStore.user?.email || ''
  const name = authStore.profile?.name || ''
  const payload = active
    ? { docId: props.docData.id, facilityId: props.docData.facilityId, active: true, reason: grantReason.value,
        grantedBy: email, grantedByName: name, grantedAt: new Date(), updatedBy: email, updatedAt: new Date() }
    : { docId: props.docData.id, facilityId: props.docData.facilityId, active: false,
        revokedBy: email, revokedByName: name, revokedAt: new Date(), updatedBy: email, updatedAt: new Date() }
  isProcessing.value = true
  try {
    await setDoc(doc(db, 'backdateGrants', props.docData.id), payload, { merge: true })
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: active ? AUDIT_ACTION.BACKDATE_GRANT : AUDIT_ACTION.BACKDATE_REVOKE,
      by: email, byName: name, result: 'ok', message: active ? grantReason.value : ''
    })
    grantReason.value = ''
    showGrantForm.value = false
    auditLoaded.value = false
    auditRows.value = []
    showAuditLog.value = false
    await loadBackdateGrant()
  } catch (e) {
    await showAlert('저장 실패', `소급 결재 허용을 저장하지 못했습니다. (${e?.code || e?.message || e})`, 'error')
  } finally { isProcessing.value = false }
}

// ── 처리 기록 (ER-022) ──
// 펼칠 때만 읽는다 (읽기 비용). 문서를 닫으면 비운다.
const showAuditLog = ref(false)
const auditLoading = ref(false)
const auditRows = ref([])
const auditError = ref('')
const auditLoaded = ref(false)
const toggleAuditLog = async () => {
  showAuditLog.value = !showAuditLog.value
  if (!showAuditLog.value || auditLoaded.value) return
  auditLoading.value = true
  try {
    const { rows, error } = await readAuditLog(props.docData.id, props.docData.facilityId)
    auditRows.value = rows
    auditError.value = error
    auditLoaded.value = !error
  } finally { auditLoading.value = false }
}
const formatAuditAt = (v) => {
  const ms = toMillis(v)
  return ms ? new Date(ms).toLocaleString('ko-KR') : '시각 미기록'
}

const requestReview = async () => {
  const confirmed = await showConfirm('검토 요청', '지정된 검토자에게 검토를 요청하시겠습니까?')
  if (!confirmed) return
  isProcessing.value = true
  try {
    const updates = { status: '처리중', reviewRequestedAt: new Date() }
    if (reviewComment.value.trim()) updates.assigneeComment = reviewComment.value.trim()
    updates.currentApproverEmail = turnEmailOf({ ...props.docData, ...updates })   // R089 — 1차 검토자가 "내 차례"로 찾는 칸
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    reviewComment.value = ''
    emit('updated')
    // Slack 알림 → 1차 검토자에게 검토 요청 (부재 시 대리 결재자도 함께 멘션)
    {
      const firstStep = (props.docData.reviewSteps || []).find(s => !isAutoSkipped(s))
      if (firstStep?.email) {
        const ms = []
        const mk = (email, name) => { const m = mention(email, name, settingsStore.slackMemberMap); ms.push(m); return m.slack }
        let who = mk(firstStep.email, firstStep.name)
        const firstProfile = stepUserProfiles.value[firstStep.email]
        if (firstProfile?.isAbsent && firstProfile.delegateEmail) {
          who += ` ${mk(firstProfile.delegateEmail, firstProfile.delegateName)}(대리)`
        }
        sendNotify(settingsStore,
          `${who} 📋 *[${props.docData.receiptNo}] ${props.docData.title}* 문서 검토를 요청드립니다.${getAppLink()}`, ms)
        // R064 — 푸시 (제목·본문에 문서 제목 미포함 — 기준 9)
        const pushTo = [firstStep.email]
        if (firstProfile?.isAbsent && firstProfile.delegateEmail) pushTo.push(firstProfile.delegateEmail)
        sendPush({
          facilityId: authStore.activeFacilityId, toEmails: pushTo, kind: 'approval',
          title: '📋 검토 요청 — 내 차례',
          body: pushBody(`[${props.docData.receiptNo}]`, '수신 공문',
            props.docData.senderOrg ? `${props.docData.senderOrg} 발신` : '',
            authStore.profile?.name ? `${authStore.profile.name} 요청` : '',
            stepLabel(props.docData.reviewSteps)),
          link: docLink(props.docData.id), docId: props.docData.id
        })
      }
    }
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.REQUEST_REVIEW, by: authStore.user?.email, byName: authStore.profile?.name,
      result: 'ok', toStatus: '처리중'
    })
    await showAlert('요청 완료', '성공적으로 검토 요청이 전송되었습니다.')
  } catch (e) {
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.REQUEST_REVIEW, by: authStore.user?.email, byName: authStore.profile?.name,
      result: 'denied', errorCode: e?.code || '', message: e?.message || ''
    })
    await showAlert('오류', '처리에 실패했습니다.', 'error')
  } finally {
    isProcessing.value = false
  }
}

const completeDoc = async () => {
  const confirmed = await showConfirm('처리 완료', '이 문서의 처리를 최종 완료하시겠습니까?')
  if (!confirmed) return
  isProcessing.value = true
  try {
    const updates = { status: '완료', completedAt: new Date(), currentApproverEmail: '' }
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    emit('updated')
    await showAlert('처리 완료', '문서 처리가 최종 완료되었습니다.')
  } catch (e) {
    await showAlert('오류', '업데이트에 실패했습니다.', 'error')
  } finally {
    isProcessing.value = false
  }
}

// R079 — 숨은 프레임으로 인쇄 화면을 열어 공문 PDF를 드라이브에 자동 보관시킨다.
// 화면 밖(-12000px)에 실제로 렌더돼야 캡처가 된다 (display:none·visibility:hidden 금지).
// 3분 뒤 스스로 정리 — 보관은 그 안에 끝난다 (실패해도 잔재 없음).
const spawnPdfArchive = (docId) => {
  try {
    const f = document.createElement('iframe')
    f.src = `/docs/print/${docId}?auto=pdf`
    f.setAttribute('aria-hidden', 'true')
    f.style.cssText = 'position:fixed;left:-12000px;top:0;width:1100px;height:1600px;border:0'
    document.body.appendChild(f)
    setTimeout(() => f.remove(), 180000)   // R090 — 외부발송은 공문 + 결재본 두 장을 뜬다
  } catch (e) { /* 보관 실패는 인쇄 화면 버튼으로 복구 가능 */ }
}

// 승인 저장이 규칙에 거부됐을 때 "어느 조건에 걸렸는지"를 사람 말로. 규칙(firestore.rules 결재자 update 문장)의
// 조건을 같은 순서로 대조한다 — 서버는 거부 이유를 알려 주지 않으므로 여기서 짚어 준다 (ER-016).
const diagnoseApprovalDenied = (idx) => {
  const d = props.docData
  const me = authStore.user?.email || ''
  const role = authStore.profile?.role
  if (isApprovalDoc(d)) {
    if (!['reviewer', 'admin', 'superadmin'].includes(role)) {
      return `이 계정의 역할(${role || '없음'})에는 결재 권한이 없습니다. 관리자가 [사용자 관리]에서 역할을 「검토자」로 바꿔야 결재할 수 있습니다.`
    }
    if (authStore.profile?.active === false) return '승인되지 않은 계정입니다. 관리자 승인 후 결재할 수 있습니다.'
    if (d.drafterEmail === me) {
      return '자기가 기안한 문서는 자기가 결재할 수 없습니다. 결재권자가 직접 기안한 문서는 기안과 동시에 본인 단계가 결재된 것으로 처리되어 다음 결재자에게 넘어갑니다 — 이 문서가 그렇게 되어 있지 않다면 회수한 뒤 다시 상신해 주세요.'
    }
    if (d.status !== INTERNAL_STATUS.IN_REVIEW) return `결재중 상태의 문서만 승인할 수 있습니다. (현재: ${d.status || '-'})`
    const stepEmail = d.reviewSteps?.[idx]?.email
    if (!('currentApproverEmail' in d)) return '이 문서는 차례 정보가 없는 옛 문서입니다. 기안자가 회수한 뒤 다시 상신하면 정상 결재됩니다.'
    if (d.currentApproverEmail && d.currentApproverEmail !== me && stepEmail === me) {
      return `지금은 ${d.currentApproverEmail} 님의 차례입니다. 앞 단계 결재가 끝난 뒤 승인할 수 있습니다.`
    }
    return '권한 규칙에 막혔습니다. 화면을 새로 고쳐 문서 상태를 다시 확인해 주세요.'
  }
  if (!['reviewer', 'admin', 'superadmin', 'receiver'].includes(role) && !authStore.profile?.canReceive && d.assigneeEmail !== me) {
    return `이 계정의 역할(${role || '없음'})에는 검토 권한이 없습니다. 관리자에게 역할 변경을 요청해 주세요.`
  }
  return '권한이 없거나 저장 중 문제가 발생했습니다.'
}

// ER-021 — 승인 저장에 담길 값. **트랜잭션 안에서 다시 읽은 문서(fresh)** 와
// 그 위에 내 단계를 얹은 결재선(steps)만으로 계산한다. 화면에 남아 있던 옛 사본은 쓰지 않는다.
const buildApproveUpdates = (fresh, steps, i, isInternalDoc, isDelegated) => {
  const updates = { reviewSteps: steps }
  if (!fresh.reviewRequestedAt) updates.reviewRequestedAt = new Date()
  const isFinal = i === steps.length - 1
  // 내부문서는 상태 체계가 다르다 (결재중/완결) — 보안 규칙도 이 값만 허용한다
  if (isInternalDoc) {
    updates.status = isFinal ? INTERNAL_STATUS.COMPLETED : INTERNAL_STATUS.IN_REVIEW
    // R065(F-3) — 차례 전진 + 대결 실명. 규칙이 저장된 currentApproverEmail 로 "지금 차례"를 대조한다.
    updates.currentApproverEmail = isFinal ? '' : (steps.find(s => !s.isApproved)?.email || '')
    updates.lastDelegatedBy = isDelegated ? authStore.user.email : ''
    // T035b — 사람 승인 수. 저장값 +1 이 아니라 결재선에서 다시 센다 (옛 문서도 자동 교정).
    // 기안자 본인 단계(ER-020)는 사람이 새로 결재한 것이 아니므로 세지 않는다.
    updates.approvedCount = steps.filter(s => s.isApproved && !isAutoSkipped(s) && !s.isDrafterStep).length
  } else {
    updates.status = isFinal ? '완료' : '검토중'
  }
  if (isFinal) updates.completedAt = new Date()
  // R094 — 승인 취소의 근거. **실제로 누른 사람**(대결이면 대리인)과 서버 결재선에서 다시 찾은 단계 위치(i).
  // 다음 사람이 승인하면 이 값이 그 사람으로 바뀌므로 "다음 결재자 승인 전까지만 취소"가 저절로 성립한다.
  updates.lastApprovedBy = authStore.user?.email || ''
  updates.lastApprovedStepIndex = i
  // 담당자 개념이 없는 내부문서는 담당자 전용 필드를 갱신하지 않는다
  if (!isInternalDoc) {
    const userEmail = authStore.user?.email
    if (userEmail && userEmail === fresh.assigneeEmail && !fresh.assigneeReadAt) updates.assigneeReadAt = new Date()
    if (userEmail && userEmail === fresh.assigneeEmail && steps[i].comment) updates.assigneeCommentReadAt = steps[i].approvedAt
  }
  // R089 결재 색인 — 결재선과 같은 저장에 함께 쓴다 (따로 쓰면 둘이 어긋날 틈이 생긴다)
  Object.assign(updates, approvalIndexOf({ ...fresh, ...updates }))
  if (!isInternalDoc) updates.currentApproverEmail = turnEmailOf({ ...fresh, ...updates })
  return updates
}

const approveReview = async (idx) => {
  const isInternalDoc = isApprovalDoc(props.docData)
  const isDelegated = props.docData.reviewSteps?.[idx]?.email !== authStore.user?.email
  const confirmMsg = isDelegated
    ? `${props.docData.reviewSteps[idx].name?.replace(/ *\(자동생략\)/, '') || '검토자'} 님의 부재로 대리 결재(대결)합니다.\n내용을 모두 확인하였으며, 승인하시겠습니까?\n\n※ 대결 사실이 결재 이력에 기록됩니다.`
    : '내용을 모두 확인하였으며, 승인하시겠습니까?'

  // ER-025 — 소급 결재일 검증. 날짜·사유가 모두 있어야 하고, 앞 단계보다 이르거나 미래일 수 없다.
  let backdateApproval = null
  if (useBackdate.value && !canUseBackdate.value) {
    await showAlert('허용되지 않음', '이 문서에는 소급 결재가 허용되어 있지 않습니다. 관리자에게 요청해 주세요.', 'error'); return
  }
  if (useBackdate.value) {
    if (!backdateDay.value) { await showAlert('결재일 필요', '실제 결재한 날짜를 골라 주세요.', 'error'); return }
    if (!backdateReason.value) { await showAlert('사유 필요', '지난 날짜로 처리하는 사유를 적어 주세요. 대장에 그대로 남습니다.', 'error'); return }
    if (backdateMin.value && backdateDay.value < backdateMin.value) {
      await showAlert('날짜 범위', `앞 단계 결재일(또는 접수·상신일)보다 이를 수 없습니다. ${backdateMin.value} 이후로 골라 주세요.`, 'error'); return
    }
    if (backdateDay.value > backdateMax.value) { await showAlert('날짜 범위', '오늘 이후 날짜로는 처리할 수 없습니다.', 'error'); return }
    // 그날 업무시간(18:00)으로 기록한다 — 시각까지 진술하게 하면 번거롭고, 날짜가 핵심이다.
    backdateApproval = { at: new Date(`${backdateDay.value}T18:00:00`), reason: backdateReason.value,
      grantedBy: backdateGrant.value?.grantedBy || '' }
  }

  const backdateNote = backdateApproval
    ? `\n\n※ 지난 날짜로 처리합니다 — 결재일 ${backdateDay.value}\n사유: ${backdateReason.value}\n(소급 입력한 사람과 시각도 함께 기록됩니다)`
    : ''
  const confirmed = await showConfirm(isDelegated ? '대결 승인' : '검토 승인', confirmMsg + backdateNote)
  if (!confirmed) return
  isProcessing.value = true
  let updates = null
  let savedSteps = null      // 트랜잭션이 실제로 저장한 결재선 (알림 문구가 이것을 쓴다)
  let savedIdx = idx         // 서버 결재선에서 내 단계의 실제 위치
  try {
    // ER-021 — **저장 직전에 문서를 다시 읽는다** (트랜잭션).
    // 전에는 화면이 목록을 불러온 시점의 결재선 사본을 통째로 저장했다. 그 사이에 다른 사람이
    // 승인했으면 그 승인이 지워졌다 — "결재한 문서가 풀린다"의 정체.
    // 이제 서버의 최신 결재선 위에 **내 단계 한 칸만** 얹는다. 단계는 번호가 아니라 **이메일로** 다시 찾는다
    // (그 사이 결재선이 바뀌었을 수 있다).
    const targetEmail = props.docData.reviewSteps?.[idx]?.email || ''
    const docRef = doc(db, 'documents', props.docData.id)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef)
      if (!snap.exists()) throw new Error('STALE::문서를 찾을 수 없습니다. 이미 삭제됐을 수 있어요.')
      const fresh = snap.data()
      // ER-016 — 단계 객체까지 복사한다. 얕은 복사([...])는 같은 객체를 가리켜 화면 데이터를 먼저 바꿨다.
      const reviewSteps = (fresh.reviewSteps || []).map(s => ({ ...s }))
      let i = targetEmail ? reviewSteps.findIndex(s => s.email === targetEmail) : idx
      if (i === -1) i = idx
      if (!reviewSteps[i]) throw new Error('STALE::결재선이 바뀌었습니다. 새로 고친 뒤 다시 시도해 주세요.')
      if (reviewSteps[i].isApproved) throw new Error('STALE::이 단계는 이미 결재되었습니다. 새로 고쳐 확인해 주세요.')
      // 앞 단계가 모두 끝났는지 서버 값으로 다시 확인한다 (화면이 낡았을 수 있다)
      if (reviewSteps.slice(0, i).some(s => !s.isApproved)) {
        throw new Error('STALE::앞 단계 결재가 아직 끝나지 않았습니다. 새로 고쳐 확인해 주세요.')
      }
      reviewSteps[i].isApproved = true
      // ER-025 — 소급 입력이면 결재일은 진술한 날짜, 그리고 **언제 누가 소급 입력했는지**를 함께 남긴다.
      if (backdateApproval) {
        reviewSteps[i].approvedAt = backdateApproval.at
        reviewSteps[i].backdated = true
        reviewSteps[i].backdatedAt = new Date()
        reviewSteps[i].backdatedBy = authStore.user?.email || ''
        reviewSteps[i].backdatedReason = backdateApproval.reason
        reviewSteps[i].backdateGrantedBy = backdateApproval.grantedBy
      } else {
        reviewSteps[i].approvedAt = new Date()
      }
      if (isDelegated) {
        reviewSteps[i].delegatedBy = authStore.user.email
        reviewSteps[i].delegatedByName = authStore.profile?.name || authStore.user.email
      }
      if (reviewComment.value.trim()) reviewSteps[i].comment = reviewComment.value.trim()
      updates = buildApproveUpdates(fresh, reviewSteps, i, isInternalDoc, isDelegated)
      savedSteps = reviewSteps
      savedIdx = i
      tx.update(docRef, updates)
    })
    Object.assign(props.docData, updates)
    // ER-022 — 성공 기록. 실패 기록은 아래 catch 에 있다 (둘 다 남겨야 나중에 설명이 된다).
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.APPROVE, by: authStore.user?.email, byName: authStore.profile?.name,
      result: 'ok', stepIndex: savedIdx, stepTitle: stepTitle(savedSteps?.[savedIdx] || {}),
      stepEmail: savedSteps?.[savedIdx]?.email || '',
      toStatus: updates.status || '',
      delegatedFor: isDelegated ? (savedSteps?.[savedIdx]?.email || '') : '',
      message: backdateApproval ? `소급 결재일 ${backdateDay.value} - ${backdateReason.value}` : ''
    })
    reviewComment.value = ''
    useBackdate.value = false
    backdateDay.value = ''
    backdateReason.value = ''
    emit('updated')
    // 승인 저장은 위에서 끝났다. 아래 알림·푸시·PDF 보관은 **후속 작업**이라 실패해도 "승인 실패"로 알리지 않는다
    // (ER-014 — 승인은 됐는데 권한 오류 창이 떠 사용자가 혼란). 원인은 콘솔에 남긴다.
    // ER-028 — 이 블록은 **트랜잭션이 실제로 저장한 값**(savedSteps·savedIdx·updates)만 쓴다.
    // 결재선 변수(reviewSteps)는 트랜잭션 콜백 안에서만 선언돼 여기서 쓰면 ReferenceError 인데,
    // 아래 catch 가 삼켜 v2.1.42 부터 알림·푸시·PDF 보관이 조용히 멈췄었다. 화면 번호(idx)도 낡았을 수 있다.
    // 재발 방지: tools/check-approve-scope.mjs (npm run check:approve-scope)
    // @MX:WARN: [AUTO] 후속 작업 실패를 catch 가 콘솔 경고로만 삼킨다 — 오류가 나도 화면엔 "승인 완료"만 뜬다
    // @MX:REASON: 트랜잭션 밖에서 콜백 안 변수를 쓰면 몇 주간 알림이 안 나가도 아무도 모른다 (ER-028). savedSteps·savedIdx 만 쓸 것
    // Slack 알림
    try {
      const docTitle = props.docData.title
      // 내부문서는 접수번호가 없다 (기안번호 draftNo 사용)
      const docNo = isInternalDoc ? props.docData.draftNo : props.docData.receiptNo
      // 최종 여부는 실제로 저장된 상태로 판단한다 (화면 번호 비교가 아니라)
      const isFinal = isInternalDoc ? updates.status === INTERNAL_STATUS.COMPLETED : updates.status === '완료'
      const savedComment = savedSteps[savedIdx].comment
      const commentBlock = savedComment ? `\n💬 ${stepTitle(savedSteps[savedIdx])} 코멘트: "${savedComment}"` : ''
      // R088 — 코멘트는 앞으로만 흐르지 않는다. **이미 결재한 사람**에게도 알린다.
      // 최종 결재자가 앞 결재자에게 다시 확인을 요청할 수도 있다.
      // 대결로 승인한 단계는 실제로 누른 사람(delegatedBy)도 함께 받는다. 본인은 빠진다.
      const priorApprovers = [...new Set(savedSteps.slice(0, savedIdx)
        .filter(s => s.isApproved && !isAutoSkipped(s))
        .flatMap(s => [s.email, s.delegatedBy]))]
        .filter(e => e && e !== authStore.user?.email)
      // 코멘트 본문은 넣지 않는다 — 제목 미표시와 같은 규율(잠금화면 노출). 앱에서 확인.
      const commentPush = (toEmails, title) => {
        const to = [...new Set(toEmails)].filter(Boolean)
        if (!savedComment || to.length === 0) return
        sendPush({
          facilityId: authStore.activeFacilityId, toEmails: to, kind: 'approval', title,
          body: pushBody(`[${docNo}]`, docKindLabel(props.docData),
            `${stepTitle(savedSteps[savedIdx])} 코멘트`, stepLabel(savedSteps), '앱에서 확인'),
          link: docLink(props.docData.id), docId: props.docData.id
        })
      }
      if (isFinal) {
        // 최종 승인 → 담당자에게 완료 알림 (내부문서는 담당자가 없어 기안자에게 보낸다)
        const m = isInternalDoc
          ? mention(props.docData.drafterEmail, props.docData.drafterName, settingsStore.slackMemberMap)
          : mention(props.docData.assigneeEmail, props.docData.assigneeName, settingsStore.slackMemberMap)
        sendNotify(settingsStore,
          `${m.slack} ✅ *[${docNo}] ${docTitle}* 문서의 모든 ${isInternalDoc ? '결재' : '검토'}가 완료되었습니다.${commentBlock}${getAppLink()}`, [m])
        // R064 — 푸시: 완결을 기다리는 사람(기안자·담당자)에게
        sendPush({
          facilityId: authStore.activeFacilityId,
          toEmails: [isInternalDoc ? props.docData.drafterEmail : props.docData.assigneeEmail].filter(Boolean),
          kind: 'approval', title: `✅ ${isInternalDoc ? '결재' : '검토'} 완료`,
          body: pushBody(`[${docNo}]`, docKindLabel(props.docData),
            `${savedSteps.length}단계 전원 승인`,
            savedComment ? '마지막 코멘트 있음 — 앱에서 확인' : ''),
          link: docLink(props.docData.id), docId: props.docData.id
        })
        // R088 — 최종결정권자의 코멘트를 앞서 결재한 사람들에게. 문서 주인은 위 완결 푸시가
        // '마지막 코멘트 있음'으로 함께 알리므로 같은 순간에 두 번 보내지 않는다.
        commentPush(priorApprovers, '💬 결재한 문서에 코멘트')
        // R079 — 결재가 완료되면 공문 PDF가 드라이브에 자동 보관된다 (버튼이 아니라 자동).
        // 공문 렌더는 인쇄 화면에만 있어, 숨은 프레임으로 인쇄 화면(?auto=pdf)을 열어 보관시킨다.
        // 실패해도 결재는 이미 완료 — 인쇄 화면의 [드라이브에 PDF 보관]으로 언제든 다시 저장할 수 있다.
        if (isApprovalDoc(props.docData)) spawnPdfArchive(props.docData.id)
      } else {
        // 다음 비생략 검토자에게 요청 알림 (이전 검토자 코멘트가 있으면 함께 전달)
        // 이미 승인된 뒤 단계(기안자 본인 단계 등, ER-020)는 건너뛴다 — 차례가 아닌 사람에게 "내 차례"가 가지 않게
        const nextStep = savedSteps.slice(savedIdx + 1).find(s => !s.isApproved && !isAutoSkipped(s))
        if (nextStep?.email) {
          const ms = []
          const mk = (email, name) => { const m = mention(email, name, settingsStore.slackMemberMap); ms.push(m); return m.slack }
          let who = mk(nextStep.email, nextStep.name)
          // 다음 검토자가 부재 중이면 대리 결재자도 함께 멘션
          const nextProfile = stepUserProfiles.value[nextStep.email]
          if (nextProfile?.isAbsent && nextProfile.delegateEmail) {
            who += ` ${mk(nextProfile.delegateEmail, nextProfile.delegateName)}(대리)`
          }
          sendNotify(settingsStore,
            `${who} 📋 *[${docNo}] ${docTitle}* 문서 ${isInternalDoc ? '결재' : '검토'}를 요청드립니다.${commentBlock}${getAppLink()}`, ms)
          // R064 — 푸시: 다음 결재자(부재 시 대리인 포함)
          const pushTo = [nextStep.email]
          if (nextProfile?.isAbsent && nextProfile.delegateEmail) pushTo.push(nextProfile.delegateEmail)
          sendPush({
            facilityId: authStore.activeFacilityId, toEmails: pushTo, kind: 'approval',
            title: `✍️ ${isInternalDoc ? '결재' : '검토'} 요청 — 내 차례`,
            body: pushBody(`[${docNo}]`, docKindLabel(props.docData),
              `${stepTitle(savedSteps[savedIdx])} 승인`,
              stepLabel(savedSteps),
              savedComment ? '앞 단계 코멘트 있음' : ''),
            link: docLink(props.docData.id), docId: props.docData.id
          })
        }
        // R087·R088 — 코멘트는 **문서 주인**(기안자·담당자)과 **이미 결재한 사람들**에게 알린다.
        // 다음 결재자는 위 결재요청 푸시가 '앞 단계 코멘트 있음'으로 알리므로 제외(중복 방지).
        const ownerEmail = isInternalDoc ? props.docData.drafterEmail : props.docData.assigneeEmail
        const notMe = (e) => e && e !== authStore.user?.email && e !== nextStep?.email
        if (notMe(ownerEmail)) commentPush([ownerEmail], '💬 내 문서에 코멘트')
        commentPush(priorApprovers.filter(e => notMe(e) && e !== ownerEmail), '💬 결재한 문서에 코멘트')
      }
    } catch (e) { console.warn('승인 후속 처리(알림·보관) 실패 — 승인 자체는 저장됨:', e?.code || e?.message || e) }
    await showAlert('승인 완료', '정상적으로 검토 및 승인 처리되었습니다.')
  } catch (e) {
    console.error('승인 저장 실패:', e)
    // ER-022 — **실패야말로 남겨야 한다.** 2026-09 조사에서 "눌렀는데 안 되어 있다"를 확인할
    // 기록이 없어 사람의 기억에 의존해야 했다. 이 한 줄이 그때의 공백을 메운다.
    const reason = String(e?.message || '')
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.APPROVE, by: authStore.user?.email, byName: authStore.profile?.name,
      result: reason.startsWith('STALE::') ? 'error' : 'denied',
      stepIndex: idx, stepTitle: stepTitle(props.docData.reviewSteps?.[idx] || {}),
      stepEmail: props.docData.reviewSteps?.[idx]?.email || '',
      fromStatus: props.docData.status || '',
      errorCode: e?.code || (reason.startsWith('STALE::') ? 'stale' : ''),
      message: reason.replace('STALE::', '') || diagnoseApprovalDenied(idx)
    })
    const stale = reason.startsWith('STALE::')
    await showAlert(stale ? '문서가 바뀌었습니다' : '승인 실패',
      stale ? reason.replace('STALE::', '') : `${diagnoseApprovalDenied(idx)}${e?.code ? ` (${e.code})` : ''}`,
      stale ? 'warning' : 'error')
    if (stale) emit('updated')
  } finally {
    isProcessing.value = false
  }
}

// ── 반려 처리 (내부문서 전용) ──
const startReject = () => {
  rejectReason.value = ''
  rejectFromMyStep.value = false
  isRejecting.value = true
}

const cancelReject = () => {
  isRejecting.value = false
  rejectReason.value = ''
}

const rejectDoc = async () => {
  const idx = actingStepIndex.value
  if (idx === -1) return
  const reason = rejectReason.value.trim()
  if (!reason) {
    await showAlert('반려 사유 필요', '반려 사유를 입력해주세요. 사유가 없으면 기안자가 무엇을 고쳐야 하는지 알 수 없습니다.', 'error')
    return
  }
  // 재개 지점: 처음부터=0, 내 단계부터=내 단계 인덱스
  const fromIdx = rejectFromMyStep.value ? idx : 0
  const resumeLabel = fromIdx === 0
    ? '처음부터 (결재선 1단계부터 다시)'
    : `내 단계부터 (${stepTitle(props.docData.reviewSteps[idx])} 단계부터 다시)`
  // 수신 공문은 기안자가 없다 — 담당자에게 되돌아가고, 담당자가 다시 [검토 요청]을 눌러 재개한다.
  const backTo = isApprovalDocForReject.value ? INTERNAL_STATUS.DRAFTING : '처리중'
  const backWho = isApprovalDocForReject.value ? '기안자가 다시 상신해야 합니다' : '담당자가 다시 검토 요청을 해야 합니다'
  const confirmed = await showConfirm('문서 반려',
    `이 문서를 반려하면 상태가 '${backTo}'으로 돌아가고 ${backWho}.\n\n재개 지점: ${resumeLabel}\n반려 사유: ${reason}\n\n이 작업은 되돌릴 수 없습니다. 반려하시겠습니까?`)
  if (!confirmed) return

  isProcessing.value = true
  try {
    // 반려 시점에 결재선을 초기화해 둔다 (재상신 쪽에서 rejectedFrom을 해석할 필요가 없도록).
    // fromIdx 이전 단계는 승인 기록을 그대로 보존한다 = 이력.
    const reviewSteps = (props.docData.reviewSteps || []).map((step, i) => {
      if (i < fromIdx) return step
      const { isApproved, approvedAt, isRead, readAt, comment, delegatedBy, delegatedByName, ...rest } = step
      // '(자동생략)' 접미사 제거 — 재상신 때 applyAutoSkip이 다시 붙어 이름이 누적되는 것을 막는다
      return { ...rest, name: (step.name || '').replace(/ *\(자동생략\)/g, '') }
    })
    // draftNo·docForm·drafterEmail·docType·facilityId는 쓰지 않는다 (규칙이 불변을 요구 — 부분 갱신이라 자동 보존)
    const updates = {
      status: backTo,
      reviewSteps,
      // T035b — 초기화 후 남은 사람 승인 수로 다시 센다 ('처음부터'=0 / '내 단계부터'=보존된 앞 단계 수).
      // 자동생략 단계는 isApproved:true 지만 사람이 본 것이 아니므로 세지 않는다.
      approvedCount: reviewSteps.filter(s => s.isApproved && !isAutoSkipped(s)).length,
      rejectReason: reason,
      rejectedFrom: fromIdx,
      // R065(F-3) — 반려도 결재자 문장을 지난다: 작성중으로 돌아가므로 차례는 비우고,
      // 차례 밖(대결) 반려면 본인 이메일이 규칙 검증으로 남는다.
      currentApproverEmail: '',
      lastDelegatedBy: (props.docData.reviewSteps?.[idx]?.email !== authStore.user?.email) ? authStore.user.email : '',
      // R094 — 반려로 결재선이 되돌아가면 "마지막 승인"도 없다. 남겨 두면 재상신 뒤 옛 승인자에게 취소 버튼이 살아난다.
      lastApprovedBy: '',
      lastApprovedStepIndex: null,
      rejectedBy: authStore.user.email,
      rejectedByName: authStore.profile?.name || authStore.user.email,
      // (감사 기록은 저장 성공 뒤 writeAuditLog 로 남긴다 — ER-022)
      rejectedAt: new Date()
    }
    // 수신 공문에는 내부문서 전용 필드가 없다 — 넣지 않는다 (대장·판정이 헷갈리지 않게).
    // 대신 검토 요청 표시를 지워 담당자가 [검토 요청]을 다시 누를 수 있게 한다.
    if (!isApprovalDocForReject.value) {
      delete updates.approvedCount
      delete updates.lastDelegatedBy
      updates.reviewRequestedAt = null
      updates.currentApproverEmail = ''   // R089 — 담당자에게 돌아갔으니 결재 차례인 사람이 없다
    }
    Object.assign(updates, approvalIndexOf(updates))   // R089 — 되돌린 단계의 결재는 색인에서도 빠진다
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.REJECT, by: authStore.user?.email, byName: authStore.profile?.name,
      result: 'ok', stepIndex: idx, stepTitle: stepTitle(props.docData.reviewSteps?.[idx] || {}),
      fromStatus: props.docData.status || '', toStatus: backTo, message: reason
    })
    isRejecting.value = false
    rejectReason.value = ''
    emit('updated')
    // Slack 알림 → 되돌아간 사람에게 통보 (내부=기안자 / 수신 공문=담당자). 실패해도 반려 자체는 성공 처리
    {
      const toEmail = isApprovalDocForReject.value ? props.docData.drafterEmail : props.docData.assigneeEmail
      const toName = isApprovalDocForReject.value ? props.docData.drafterName : props.docData.assigneeName
      const docNo = props.docData.draftNo || props.docData.receiptNo || ''
      const m = mention(toEmail, toName, settingsStore.slackMemberMap)
      sendNotify(settingsStore,
        `${m.slack} ↩️ *[${docNo}] ${props.docData.title}* 문서가 반려되었습니다.\n📝 반려 사유: "${reason}"\n🔁 재개 지점: ${resumeLabel}${getAppLink()}`, [m])
      // R064 — 푸시: 기안자에게 (사유는 앱에서 — 잠금화면에 사유 노출 방지)
      sendPush({
        facilityId: authStore.activeFacilityId, toEmails: [toEmail].filter(Boolean),
        kind: 'approval', title: '↩️ 문서 반려',
        body: pushBody(`[${docNo}]`, docKindLabel(props.docData),
          authStore.profile?.name ? `${authStore.profile.name} 반려` : '반려',
          '사유는 앱에서 확인'),
        link: docLink(props.docData.id), docId: props.docData.id
      })
    }
    await showAlert('반려 완료', isApprovalDocForReject.value
      ? '문서를 반려했습니다. 기안자가 수정 후 다시 상신할 수 있습니다.'
      : '문서를 반려했습니다. 담당자가 다시 검토 요청을 할 수 있습니다.')
  } catch (e) {
    await showAlert('반려 실패', '권한이 없거나 저장 중 문제가 발생했습니다.', 'error')
  } finally {
    isProcessing.value = false
  }
}

// ── 승인 취소 (R094) ──
// 승인(approveReview)과 같은 틀이다: 저장 직전에 트랜잭션으로 다시 읽어 서버 값으로만 판정·계산하고(ER-021),
// 성공도 실패도 감사 기록에 남기며(ER-022), 알림은 저장이 끝난 뒤의 후속 작업이라 실패해도 "취소 실패"로 알리지 않는다.
const cancelApproval = async () => {
  const me = authStore.user?.email || ''
  const fromStatus = props.docData.status || ''
  const shownIdx = props.docData.lastApprovedStepIndex
  const shownStep = props.docData.reviewSteps?.[shownIdx] || {}
  const confirmed = await showConfirm('승인 취소',
    `${stepTitle(shownStep)} 단계의 내 승인을 되돌리고 차례가 나에게 돌아옵니다.\n이후 반려 또는 다시 승인할 수 있습니다.\n\n` +
    '· 다음 결재자가 승인하기 전까지만 취소할 수 있습니다.\n' +
    '· 승인할 때 남긴 코멘트도 함께 지워집니다 (처리 기록에는 남습니다).\n' +
    '· 다음 결재자에게 차례가 돌아갔다는 알림이 갑니다.\n\n승인을 취소하시겠습니까?',
    { type: 'warning', confirmText: '승인 취소' })
  if (!confirmed) return
  isProcessing.value = true
  let result = null           // 트랜잭션이 실제로 저장한 값 (알림·감사 기록이 이것을 쓴다 — ER-028)
  try {
    const docRef = doc(db, 'documents', props.docData.id)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef)
      if (!snap.exists()) throw new Error('STALE::문서를 찾을 수 없습니다. 이미 삭제됐을 수 있어요.')
      const fresh = snap.data()
      const r = buildCancelApprovalUpdates(fresh, me)
      if (!r.ok) {
        throw new Error(r.reason === 'count'
          ? 'STALE::이 문서의 승인 기록이 맞지 않아 취소할 수 없습니다. 관리자에게 결재 기록 점검을 요청해 주세요.'
          : 'STALE::다음 결재자가 이미 승인했거나 문서가 바뀌어 취소할 수 없습니다. 새로 고쳐 확인해 주세요.')
      }
      tx.update(docRef, r.updates)
      result = r
    })
    Object.assign(props.docData, result.updates)
    const removedNote = result.removedComment ? `지운 승인 코멘트: "${result.removedComment}"` : ''
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.APPROVE_CANCEL, by: me, byName: authStore.profile?.name,
      result: 'ok', stepIndex: result.stepIndex, stepTitle: stepTitle(result.step),
      stepEmail: result.step.email || '',
      fromStatus, toStatus: result.updates.status || fromStatus,
      delegatedFor: result.step.delegatedBy ? (result.step.email || '') : '',
      message: removedNote
    })
    emit('updated')
    // 후속 작업 — 차례를 잃은 다음 결재자(부재면 대리인 포함)에게 알린다. 취소한 본인은 빠진다.
    // @MX:WARN: [AUTO] 알림 실패를 catch 가 콘솔 경고로만 삼킨다 — 화면엔 "취소 완료"만 뜬다
    // @MX:REASON: 트랜잭션 콜백 안 변수(fresh·snap)를 여기서 쓰면 ReferenceError 가 조용히 삼켜진다 (ER-028). result 만 쓸 것
    try {
      const lost = result.lostTurnEmail
      if (lost && lost !== me) {
        const docNo = isApprovalDoc(props.docData) ? props.docData.draftNo : props.docData.receiptNo
        const lostStep = (props.docData.reviewSteps || []).find(s => s.email === lost) || {}
        const lostProfile = stepUserProfiles.value[lost]
        const ms = []
        const mk = (email, name) => { const m = mention(email, name, settingsStore.slackMemberMap); ms.push(m); return m.slack }
        let who = mk(lost, lostStep.name)
        const pushTo = [lost]
        if (lostProfile?.isAbsent && lostProfile.delegateEmail && lostProfile.delegateEmail !== me) {
          who += ` ${mk(lostProfile.delegateEmail, lostProfile.delegateName)}(대리)`
          pushTo.push(lostProfile.delegateEmail)
        }
        sendNotify(settingsStore,
          `${who} ↩️ *[${docNo}] ${props.docData.title}* 앞 단계(${stepTitle(result.step)}) 승인이 취소되어 차례가 돌아갔습니다. 다시 승인되면 알려 드립니다.${getAppLink()}`, ms)
        // R064·R087 — 푸시 제목·본문에 문서 제목을 넣지 않는다 (잠금화면 노출)
        sendPush({
          facilityId: authStore.activeFacilityId, toEmails: pushTo, kind: 'approval',
          title: '↩️ 앞 단계 승인 취소',
          body: pushBody(`[${docNo}]`, docKindLabel(props.docData),
            `${stepTitle(result.step)} 승인 취소`, '차례가 앞 단계로 돌아갔습니다'),
          link: docLink(props.docData.id), docId: props.docData.id
        })
      }
    } catch (e) { console.warn('승인 취소 후속 처리(알림) 실패 — 취소 자체는 저장됨:', e?.code || e?.message || e) }
    await showAlert('승인 취소 완료', '내 승인을 되돌렸습니다. 이제 반려하거나 다시 승인할 수 있습니다.')
  } catch (e) {
    console.error('승인 취소 저장 실패:', e)
    const reason = String(e?.message || '')
    const stale = reason.startsWith('STALE::')
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.APPROVE_CANCEL, by: me, byName: authStore.profile?.name,
      result: stale ? 'error' : 'denied',
      stepIndex: Number.isInteger(shownIdx) ? shownIdx : -1, stepTitle: stepTitle(shownStep), stepEmail: shownStep.email || '',
      fromStatus,
      errorCode: e?.code || (stale ? 'stale' : ''),
      message: reason.replace('STALE::', '') || '권한 규칙에 막혔습니다'
    })
    await showAlert(stale ? '문서가 바뀌었습니다' : '승인 취소 실패',
      stale ? reason.replace('STALE::', '') : `권한이 없거나 저장 중 문제가 발생했습니다.${e?.code ? ` (${e.code})` : ''}`,
      stale ? 'warning' : 'error')
    if (stale) emit('updated')
  } finally {
    isProcessing.value = false
  }
}

// ── 회수 (내부문서 전용, T035b) ──
// 상신을 되돌린다. 삭제가 아니므로 문서번호(draftNo)는 그대로 남고, 고친 뒤 같은 번호로 다시 상신한다.
const recallDoc = async () => {
  const confirmed = await showConfirm('상신 회수',
    `이 문서를 회수하면 상태가 '작성중'으로 돌아가고 결재선이 처음으로 초기화됩니다.\n\n문서번호 ${props.docData.draftNo}는 그대로 유지됩니다.\n고친 뒤 다시 상신하면 같은 번호로 올라갑니다.\n결재자에게 회수 알림이 갑니다.\n\n회수하시겠습니까?`)
  if (!confirmed) return

  isProcessing.value = true
  try {
    // 알림 대상은 초기화 전 결재선에서 잡는다 (회수 후에는 승인 표시가 사라져 판정할 수 없다)
    const nextStep = (props.docData.reviewSteps || []).find(s => !isAutoSkipped(s))
    // 전 단계 초기화. '(자동생략)' 접미사도 지운다 — 재상신 때 applyAutoSkip 이 다시 붙여 이름이 누적되는 것을 막는다
    // (반려 처리와 같은 이유·같은 방식).
    const reviewSteps = (props.docData.reviewSteps || []).map((step) => {
      const { isApproved, approvedAt, isRead, readAt, comment, delegatedBy, delegatedByName, ...rest } = step
      return { ...rest, name: (step.name || '').replace(/ *\(자동생략\)/g, '') }
    })
    // draftNo·docForm·drafterEmail·docType·facilityId·docNo*·categoryCode·categoryName 은 쓰지 않는다
    // (규칙이 불변을 요구 — 부분 갱신이라 건드리지 않으면 자동 보존된다)
    const updates = {
      status: INTERNAL_STATUS.DRAFTING,
      reviewSteps,
      approvedCount: 0,
      recalledAt: new Date(),
      // R089 — 회수하면 차례인 사람이 없다. 비워 두지 않으면 회수 전 결재자에게 계속 "내 차례"로 걸린다
      currentApproverEmail: '',
      ...approvalIndexOf({ reviewSteps })
    }
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    writeAuditLog({
      docId: props.docData.id, facilityId: props.docData.facilityId,
      action: AUDIT_ACTION.RECALL, by: authStore.user?.email, byName: authStore.profile?.name,
      result: 'ok', fromStatus: INTERNAL_STATUS.IN_REVIEW, toStatus: INTERNAL_STATUS.DRAFTING
    })
    emit('updated')
    // Slack 알림 → 결재 차례였던 결재자에게 회수 통보 (실패해도 회수 자체는 성공 처리)
    if (nextStep?.email) {
      const m = mention(nextStep.email, nextStep.name, settingsStore.slackMemberMap)
      sendNotify(settingsStore,
        `${m.slack} ↩️ *[${props.docData.draftNo}] ${props.docData.title}* 문서가 기안자에 의해 회수되었습니다. 수정 후 같은 번호로 다시 상신됩니다.${getAppLink()}`, [m])
      // R064 — 푸시: 결재 차례였던 결재자에게
      sendPush({
        facilityId: authStore.activeFacilityId, toEmails: [nextStep.email], kind: 'approval',
        title: '↩️ 상신 회수',
        body: pushBody(`[${props.docData.draftNo}]`, docKindLabel(props.docData),
          authStore.profile?.name ? `${authStore.profile.name} 회수` : '기안자 회수',
          '결재하지 않으셔도 됩니다'),
        link: docLink(props.docData.id), docId: props.docData.id
      })
    }
    await showAlert('회수 완료', '상신을 회수했습니다. 기안 화면의 임시저장 목록에서 이어서 고칠 수 있어요.')
  } catch (e) {
    await showAlert('회수 실패', '권한이 없거나 저장 중 문제가 발생했습니다.', 'error')
  } finally {
    isProcessing.value = false
  }
}

// ── 문서 취소 (내부문서 전용, T036b) ──
// 번호를 받은 문서는 지울 수 없다(결번). 안 쓰기로 한 문서는 '취소'로 표시해 번호를 남긴다.
// 되돌리는 기능은 없다 — 되돌릴 수 있으면 임시 표시가 되어 감사 의미를 잃는다.
const startCancel = () => {
  cancelReason.value = ''
  isCancelling.value = true
}

const cancelCancel = () => {
  isCancelling.value = false
  cancelReason.value = ''
}

const cancelDoc = async () => {
  const reason = cancelReason.value.trim()
  if (!reason) {
    await showAlert('취소 사유 필요', '취소 사유를 입력해주세요. 사유가 없으면 나중에 이 문서를 왜 쓰지 않았는지 설명할 수 없습니다.', 'error')
    return
  }
  const confirmed = await showConfirm('문서 취소',
    `문서번호 ${props.docData.draftNo}는 남고, 목록에서 '취소'로 표시됩니다.\n번호가 빠지지 않도록 문서를 지우지 않고 취소로 남깁니다.\n\n취소 사유: ${reason}\n\n⚠️ 취소는 되돌릴 수 없습니다. 취소하시겠습니까?`)
  if (!confirmed) return

  isProcessing.value = true
  try {
    // draftNo·docForm·drafterEmail·docType·facilityId·docNo*·categoryCode·categoryName 은 쓰지 않는다
    // (규칙이 불변을 요구 — 부분 갱신이라 건드리지 않으면 자동 보존된다)
    const updates = {
      status: INTERNAL_STATUS.CANCELLED,
      cancelReason: reason,
      cancelledAt: new Date(),
      cancelledBy: authStore.user.email,
      cancelledByName: authStore.profile?.name || authStore.user.email
    }
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    isCancelling.value = false
    cancelReason.value = ''
    emit('updated')
    // Slack 알림은 보내지 않는다 — 상신 전(작성중) 문서라 결재자가 알고 있을 이유가 없다
    // (결재중이었다면 회수 시점에 이미 알림이 갔다).
    await showAlert('취소 완료', '문서를 취소했습니다. 문서번호는 대장에 그대로 남습니다.')
  } catch (e) {
    await showAlert('취소 실패', '권한이 없거나 저장 중 문제가 발생했습니다.', 'error')
  } finally {
    isProcessing.value = false
  }
}

// ── 외부발송 사후관리 (v2.1 배치 ④) — 반송·재발송·취소 ──
// 권한: 기안자 본인 또는 관리자(규칙과 동일). 화면은 편의, 규칙이 최종 관문.
const canManageOutbound = computed(() =>
  isOutboundDoc.value &&
  (props.docData.drafterEmail === currentUserEmail.value || isAdminOrReceiver.value))
const canMarkReturned = computed(() => canManageOutbound.value && props.docData.status === INTERNAL_STATUS.SENT)
const canResend = computed(() => canManageOutbound.value && props.docData.status === INTERNAL_STATUS.RETURNED)
const canCancelOutbound = computed(() => canManageOutbound.value && props.docData.status === INTERNAL_STATUS.RETURNED)

const markReturned = async () => {
  const reason = await showPrompt('반송 사유', '반송 사유를 입력하세요 (예: 수취 거부, 주소 오기).\n대장에 그대로 남습니다.', { required: true, multiline: true })
  if (reason === null) return
  isProcessing.value = true
  try {
    const updates = { status: INTERNAL_STATUS.RETURNED, returnReason: reason, returnedAt: new Date(), returnedBy: currentUserEmail.value }
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    emit('updated')
    await showAlert('반송 처리', '반송으로 표시했습니다. 재발송하거나 취소할 수 있습니다.')
  } catch (e) { await showAlert('처리 실패', '권한이 없거나 저장 중 문제가 발생했습니다.', 'error') }
  finally { isProcessing.value = false }
}
const resendOutbound = async () => {
  if (!await showConfirm('재발송', '이 공문을 다시 발송 처리할까요? (발송완료로 되돌아갑니다)')) return
  // R083 — 재발송도 방식을 대장에 기록한다 (통합포털 재발송은 인쇄 화면의 포털 발송으로만 — 상대 시설에 문서를 새로 만들어야 해서).
  const RESEND_METHODS = SEND_METHODS.filter(m => m.value !== 'portal')
  const answer = await showPrompt('재발송 방식',
    `어떤 방식으로 다시 발송했나요? 아래 중 하나를 입력해 주세요. (발송대장에 기록됩니다)\n\n${RESEND_METHODS.map(m => m.label).join(' · ')}`,
    { required: true, placeholder: '예: 인편' })
  if (answer === null) return
  const method = RESEND_METHODS.find(m => m.label === answer.trim())
  if (!method) { await showAlert('재발송', `방식은 ${RESEND_METHODS.map(m => m.label).join('·')} 중 하나로 입력해 주세요.`, 'error'); return }
  let sentEmailTo = ''
  if (method.value === 'email') {
    sentEmailTo = await showPrompt('받는 곳 이메일', '받는 곳 이메일 주소를 입력해 주세요. (발송대장에 기록됩니다)', { required: true, placeholder: '예: office@agency.go.kr' })
    if (sentEmailTo === null) return
    if (!sentEmailTo.includes('@')) { await showAlert('재발송', '이메일 발송은 받는 곳 주소를 기록해야 해요.', 'error'); return }
  }
  isProcessing.value = true
  try {
    const updates = {
      status: INTERNAL_STATUS.SENT,
      sendMethod: method.value,
      ...(method.value === 'email' ? { sentEmailTo } : {}),
      sentAt: new Date(),
      sentBy: currentUserEmail.value
    }
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    emit('updated')
    await showAlert('재발송', '다시 발송완료로 표시했습니다.')
  } catch (e) { await showAlert('처리 실패', '권한이 없거나 저장 중 문제가 발생했습니다.', 'error') }
  finally { isProcessing.value = false }
}
const cancelOutbound = async () => {
  const reason = await showPrompt('발송 취소 사유', '발송 취소 사유를 입력하세요.\n번호는 대장에 남고 상태만 취소로 표시됩니다.', { required: true, multiline: true })
  if (reason === null) return
  if (!await showConfirm('발송 취소', `취소 사유: ${reason}\n\n⚠️ 취소는 되돌릴 수 없습니다.`)) return
  isProcessing.value = true
  try {
    const updates = { status: INTERNAL_STATUS.CANCELLED, cancelReason: reason, cancelledAt: new Date(), cancelledBy: currentUserEmail.value, cancelledByName: authStore.profile?.name || currentUserEmail.value }
    await updateDoc(doc(db, 'documents', props.docData.id), updates)
    Object.assign(props.docData, updates)
    emit('updated')
    await showAlert('취소 완료', '발송을 취소로 표시했습니다. 번호는 대장에 남습니다.')
  } catch (e) { await showAlert('처리 실패', '권한이 없거나 저장 중 문제가 발생했습니다.', 'error') }
  finally { isProcessing.value = false }
}

const close = () => emit('close')

const formatDate = (timestamp) => {
  if (!timestamp) return '-'
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp)
  return date.toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const openFolder = async (file) => {
  if (file.status === 'pending') { await showAlert('파일 열기', '구글 드라이브와 연동되지 않은 파일입니다.', 'error'); return }
  if (props.docData.driveSubFolderId) {
    window.open(`https://drive.google.com/drive/folders/${props.docData.driveSubFolderId}`, '_blank')
  } else if (props.docData.driveFolderId) {
    window.open(`https://drive.google.com/drive/search?q=${encodeURIComponent('"' + props.docData.receiptNo + '"')}`, '_blank')
  } else {
    await showAlert('폴더 열기', '연결된 구글 드라이브 폴더 정보가 없습니다.', 'error')
  }
}
</script>

<style scoped>
/* 모바일 터치 크기 (T026) — 데스크톱은 건드리지 않는다.
 *
 * 결재 버튼(승인·반려·회수·취소)이 38px 였다. 휴대폰에서 승인과 반려가 8px 간격으로 붙어 있어
 * 엄지로 누르면 옆 버튼을 누르기 쉽다. 이 앱에서 가장 되돌리기 어려운 동작이라 44px 로 올린다.
 * (반려는 즉시 반려가 아니라 사유 입력으로 넘어가므로 오타는 되돌릴 수 있다 — 그래서 크기만 손본다)
 *
 * 버튼이 12개라 클래스를 하나씩 고치지 않고 푸터 규칙 하나로 처리한다 (외과수술 · 누락 방지).
 */
@media (max-width: 767px) {
  .modal-footer button { min-height: 44px; }
  .modal-close { min-width: 44px; min-height: 44px; }
}

/* v2.1 배치 ② — 편집기 본문(HTML) 표·목록 서식 (결재자가 상세에서 읽는 자리). v-html 이라 :deep() */
.doc-body-html :deep(table) { border-collapse: collapse; width: 100%; margin: 6px 0; table-layout: fixed; }
.doc-body-html :deep(th), .doc-body-html :deep(td) { border: 1px solid #cbd5e1; padding: 4px 7px; vertical-align: top; word-break: break-word; }
.doc-body-html :deep(th) { background: #f1f5f9; font-weight: 700; }
.doc-body-html :deep(ul) { list-style: disc; padding-left: 1.4em; }
.doc-body-html :deep(ol) { list-style: decimal; padding-left: 1.4em; }
.doc-body-html :deep(p) { margin: 3px 0; }
/* 공백·빈 줄 보존 — 편집기(Toast UI)는 연속 공백·빈 줄을 그대로 보여 주는데, 여기서 일반 HTML로
   그리면 브라우저가 연속 공백을 한 칸으로 줄이고 빈 <p>는 높이 0이 된다. 그러면 편집기에서 맞춘 들여쓰기·정렬이
   인쇄물·드라이브 PDF(인쇄 화면 캡처)에서 무너진다. pre-wrap = 공백은 그대로, 줄바꿈은 자동. */
.doc-body-html :deep(p), .doc-body-html :deep(li), .doc-body-html :deep(td), .doc-body-html :deep(th),
.doc-body-html :deep(h1), .doc-body-html :deep(h2), .doc-body-html :deep(h3), .doc-body-html :deep(blockquote) { white-space: pre-wrap; }
.doc-body-html :deep(p:empty)::before { content: '\00a0'; }

</style>
