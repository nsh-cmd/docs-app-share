<template>
  <div class="rich-editor border border-slate-200 rounded-xl focus-within:ring-2 focus-within:ring-blue-500 transition bg-white"
    :class="paperMode ? '' : 'overflow-hidden'">
    <!-- 툴바 — 한글(HWP) 순서로 묶었다: 글자 크기 → 굵게·기울임·밑줄·취소선 → 글자색 →
         정렬 → 들여쓰기·내어쓰기 → 목록 → 표 → 실행 취소·다시 실행 → 단축키 안내.
         쪽 보기에서는 툴바가 화면 위에 붙어 따라온다. -->
    <div v-if="editor" class="relative flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-slate-100 bg-slate-50 select-none rounded-t-xl"
      :class="{ 'sticky top-0 z-20 shadow-sm': paperMode }">
      <!-- ① 글자 크기 — 공문 본문 기본은 지정 없음(인쇄 서식 기본값 14px). 필요한 곳만 키운다 -->
      <select class="tb-select" :value="currentFontSize" title="글자 크기 (크게 Alt+Shift+E · 작게 Alt+Shift+R)" @change="setFontSize($event.target.value)">
        <option value="">크기</option>
        <option v-for="s in FONT_SIZES" :key="s" :value="s">{{ s }}</option>
      </select>
      <span class="sep"></span>

      <!-- ② 글자 모양 -->
      <button type="button" class="tb" :class="{ on: editor.isActive('bold') }" title="굵게 (Ctrl+B)" @click="editor.chain().focus().toggleBold().run()"><b>B</b></button>
      <button type="button" class="tb italic" :class="{ on: editor.isActive('italic') }" title="기울임 (Ctrl+I)" @click="editor.chain().focus().toggleItalic().run()">I</button>
      <button type="button" class="tb underline" :class="{ on: editor.isActive('underline') }" title="밑줄 (Ctrl+U)" @click="editor.chain().focus().toggleUnderline().run()">U</button>
      <button type="button" class="tb line-through" :class="{ on: editor.isActive('strike') }" title="취소선 (Ctrl+Shift+S)" @click="editor.chain().focus().toggleStrike().run()">S</button>
      <span class="sep"></span>

      <!-- ③ 글자색 · 서식 지우기 -->
      <label class="tb relative" title="글자 색">
        <span :style="{ borderBottom: '3px solid ' + (currentColor || '#0f172a') }" class="leading-none px-0.5">A</span>
        <input type="color" class="absolute inset-0 opacity-0 cursor-pointer" :value="currentColor || '#0f172a'" @input="editor.chain().focus().setColor($event.target.value).run()">
      </label>
      <button type="button" class="tb text-[11px]" title="글자 서식 지우기 (크기·색·굵게 등)" @click="editor.chain().focus().unsetAllMarks().unsetColor().unsetFontSize().run()">지움</button>
      <span class="sep"></span>

      <!-- ④ 문단 정렬 (왼쪽·가운데·오른쪽·양쪽) -->
      <button type="button" class="tb" :class="{ on: editor.isActive({ textAlign: 'left' }) }" title="왼쪽 정렬" @click="editor.chain().focus().setTextAlign('left').run()">⯇</button>
      <button type="button" class="tb" :class="{ on: editor.isActive({ textAlign: 'center' }) }" title="가운데 정렬" @click="editor.chain().focus().setTextAlign('center').run()">☰</button>
      <button type="button" class="tb" :class="{ on: editor.isActive({ textAlign: 'right' }) }" title="오른쪽 정렬" @click="editor.chain().focus().setTextAlign('right').run()">⯈</button>
      <button type="button" class="tb" :class="{ on: editor.isActive({ textAlign: 'justify' }) }" title="양쪽 정렬" @click="editor.chain().focus().setTextAlign('justify').run()">☷</button>
      <span class="sep"></span>

      <!-- ⑤ 들여쓰기 · 내어쓰기 -->
      <button type="button" class="tb" title="들여쓰기 (Tab)" @click="editor.chain().focus().indent().run()">⇥</button>
      <button type="button" class="tb" title="내어쓰기 (Shift+Tab)" @click="editor.chain().focus().outdent().run()">⇤</button>
      <span class="sep"></span>

      <!-- ⑥ 목록 -->
      <button type="button" class="tb" :class="{ on: editor.isActive('bulletList') }" title="글머리 기호" @click="editor.chain().focus().toggleBulletList().run()">•≡</button>
      <button type="button" class="tb" :class="{ on: editor.isActive('orderedList') }" title="문단 번호" @click="editor.chain().focus().toggleOrderedList().run()">1≡</button>
      <span class="sep"></span>

      <!-- ⑦ 표 — 만들기는 늘 보이고, 커서가 표 안에 있을 때만 행·열·셀 조작이 나온다 -->
      <button type="button" class="tb" title="표 만들기 (3×3)" @click="editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: false }).run()">▦</button>
      <template v-if="editor.isActive('table')">
        <button type="button" class="tb text-[11px]" title="아래에 줄 추가 (Ctrl+Enter)" @click="editor.chain().focus().addRowAfter().run()">+행</button>
        <button type="button" class="tb text-[11px]" title="오른쪽에 칸 추가" @click="editor.chain().focus().addColumnAfter().run()">+열</button>
        <button type="button" class="tb text-[11px]" title="줄 지우기" @click="editor.chain().focus().deleteRow().run()">−행</button>
        <button type="button" class="tb text-[11px]" title="칸 지우기" @click="editor.chain().focus().deleteColumn().run()">−열</button>
        <button type="button" class="tb text-[11px]" title="셀 합치기 (셀 여러 개를 끌어 고른 뒤 M)" :disabled="!editor.can().mergeCells()" @click="editor.chain().focus().mergeCells().run()">합침</button>
        <button type="button" class="tb text-[11px]" title="셀 나누기 (합친 셀을 고른 뒤 S)" :disabled="!editor.can().splitCell()" @click="editor.chain().focus().splitCell().run()">나눔</button>
        <button type="button" class="tb text-[11px]" :class="{ on: editor.isActive('tableHeader') }" title="머리글 행 켜기/끄기" @click="editor.chain().focus().toggleHeaderRow().run()">머리</button>
        <button type="button" class="tb text-[11px] text-red-600" title="표 지우기" @click="editor.chain().focus().deleteTable().run()">표✕</button>
      </template>
      <span class="sep"></span>

      <!-- ⑧ 실행 취소 · 다시 실행 -->
      <button type="button" class="tb" title="실행 취소 (Ctrl+Z)" :disabled="!editor.can().undo()" @click="editor.chain().focus().undo().run()">↶</button>
      <button type="button" class="tb" title="다시 실행 (Ctrl+Y)" :disabled="!editor.can().redo()" @click="editor.chain().focus().redo().run()">↷</button>

      <!-- ⑨ 단축키 안내 (앱 안 작은 창 — 브라우저 대화상자 아님) -->
      <button ref="helpBtn" type="button" class="tb text-[11px] ml-auto" :class="{ on: showKeys }" title="단축키 보기"
        :aria-expanded="showKeys" @click="showKeys = !showKeys">단축키</button>
      <div v-if="showKeys" ref="helpEl" role="dialog" aria-label="단축키"
        class="absolute right-2 top-full mt-1 z-30 w-[300px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-left">
        <p class="text-[12px] font-bold text-slate-700 mb-2">단축키</p>
        <dl class="space-y-1">
          <div v-for="k in SHORTCUTS" :key="k.keys" class="flex gap-2 text-[12px] leading-snug">
            <dt class="shrink-0 w-[104px] font-mono text-[11px] text-slate-600">{{ k.keys }}</dt>
            <dd class="text-slate-700">{{ k.label }}</dd>
          </div>
        </dl>
        <p class="text-[11px] text-slate-400 mt-2 leading-snug">한글의 표 만들기(Ctrl+N, T)는 브라우저가 Ctrl+N(새 창)을 먼저 가져가 쓸 수 없어요 — ▦ 단추를 쓰세요.</p>
      </div>
    </div>

    <!-- A4 쪽 보기 — 기안 화면(서식 폼 안)에서. 종이 위 안내선은 인쇄와 같은 쪽나눔 엔진이 정한다 -->
    <EditorPaper v-if="paperMode" ref="paperRef" :editor="editor" :sheet="sheet" @layout="onLayout">
      <EditorContent :editor="editor" />
    </EditorPaper>
    <EditorContent v-else :editor="editor" class="editor-body" />
  </div>
  <p v-if="paperMode" class="text-[11px] text-slate-400 mt-1 leading-relaxed">
    흰 종이가 실제 A4 한 장 크기이고, 글자가 넘어가는 자리도 인쇄와 같아요. 파란 점선은 다음 쪽이 시작되는 자리,
    맨 아래 빗금 칸은 결재란·기관정보가 들어갈 자리입니다. 띄어쓰기와 빈 줄은 쓴 그대로 인쇄됩니다.
  </p>
  <p v-else class="text-[11px] text-slate-400 mt-1">표(셀 합치기)·글자 크기·정렬·들여쓰기를 쓸 수 있어요. 띄어쓰기와 빈 줄은 쓴 그대로 인쇄됩니다. 셀을 여러 개 고르려면 마우스로 끌어 선택하세요.</p>
</template>

<script setup>
// TipTap(ProseMirror) 편집기 래퍼 — Toast UI(마크다운 메모용)에서 전환.
// 입출력은 여전히 HTML 이라 저장·인쇄·카드·PDF 는 그대로다. 저장·표시 전 살균은 상위(Draft/Print)의 sanitizeHtml.
// 공문에 필요한 확장만 싣는다 — 표(셀 병합)·글자 크기·색·정렬·들여쓰기·목록·밑줄. 이미지·링크 카드·코드블록은 넣지 않는다.
import { ref, computed, inject, onMounted, onBeforeUnmount, watch } from 'vue'
import { useEditor, EditorContent } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table'
import { TextStyle, FontSize, Color } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import { Extension, mergeAttributes } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { CellSelection } from '@tiptap/pm/tables'
import { looksLikeHtml } from '../../utils/sanitizeHtml'
import { cleanCellStyle, colgroupSpec, normalizePastedHtml } from '../../utils/pasteTable'
import { FONT_SIZES, SHORTCUTS, stepFontSize } from '../../utils/editorShortcuts'
import { DOC_SHEET_KEY } from '../../utils/sheetModel'
import EditorPaper from './EditorPaper.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  // 공문 표시값(본문 제외) — 주면 A4 쪽 보기로 그린다. 기안 화면은 provide(DOC_SHEET_KEY)로 넘긴다 (서식 폼 세 개를 거치지 않게)
  sheet: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'layout'])

// ── A4 쪽 보기 여부 (마운트 때 정해진다) ──
const injectedSheet = inject(DOC_SHEET_KEY, null)
const paperMode = !!(props.sheet || injectedSheet)
const sheet = computed(() => props.sheet || injectedSheet?.value || null)
const paperRef = ref(null)
const onLayout = (r) => emit('layout', r)

const MAX_INDENT = 8

// 들여쓰기 — 문단·제목에 data-indent(0~8)를 두고 margin-left 로 그린다. 공문의 "1. / 가. / 1)" 단 맞춤용.
// style 속성으로 나가므로 살균(ALLOWED_ATTR style·data-indent)과 인쇄 CSS 를 따로 손댈 필요가 없다.
const Indent = Extension.create({
  name: 'indent',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        indent: {
          default: 0,
          parseHTML: el => Number(el.getAttribute('data-indent')) || 0,
          renderHTML: attrs => attrs.indent
            ? { 'data-indent': attrs.indent, style: `margin-left: ${attrs.indent * 2}em` }
            : {}
        }
      }
    }]
  },
  addCommands() {
    const step = (delta) => () => ({ tr, state, dispatch }) => {
      const { from, to } = state.selection
      let changed = false
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return
        const next = Math.min(MAX_INDENT, Math.max(0, (node.attrs.indent || 0) + delta))
        if (next !== (node.attrs.indent || 0)) {
          if (dispatch) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next })
          changed = true
        }
      })
      return changed
    }
    return { indent: step(1), outdent: step(-1) }
  },
  addKeyboardShortcuts() {
    return {
      // 목록 안에서는 Tab 이 목록 단계를 바꾸므로(StarterKit) 문단에서만 들여쓰기로 쓴다
      Tab: () => this.editor.isActive('listItem') ? false : this.editor.commands.indent(),
      'Shift-Tab': () => this.editor.isActive('listItem') ? false : this.editor.commands.outdent()
    }
  }
})

// ── 한글에서 붙여 넣은 표의 모양 유지 ──
// 셀: 테두리 네 면·배경색·세로 정렬만 허용 목록으로 남긴다(cellStyle). 글꼴(함초롬)·HStyle 클래스·여백은 버린다.
// 서식이 없는 셀(기존 문서·편집기에서 만든 표)은 cellStyle 이 null → style 을 내보내지 않아 예전과 같다.
const cellStyle = {
  default: null,
  parseHTML: el => cleanCellStyle(el.getAttribute('style'), { valign: el.getAttribute('valign'), bgcolor: el.getAttribute('bgcolor') }) || null,
  renderHTML: attrs => (attrs.cellStyle ? { style: attrs.cellStyle } : {})
}
const DocTableCell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), cellStyle } } })
const DocTableHeader = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), cellStyle } } })

// 열 너비 — 첫 행의 모든 칸에 너비(colwidth)가 있을 때만(= 한글에서 붙인 표) colgroup 을 직접 쓴다.
// 기본 렌더는 px 합계로 표 폭을 고정하는데, 본문 폭에 꽉 찬 표는 % 로 저장해야 편집기·카드·인쇄 폭 어디서나 같은 비율로 그려진다.
// 너비가 없는 표(기존 문서 전부)는 기본 렌더 그대로다.
const firstRowWidths = (node) => {
  const row = node.firstChild
  if (!row) return null
  const out = []
  for (let i = 0; i < row.childCount; i++) {
    const { colspan, colwidth } = row.child(i).attrs
    for (let j = 0; j < colspan; j++) {
      if (!colwidth || !colwidth[j]) return null
      out.push(colwidth[j])
    }
  }
  return out.length ? out : null
}
const DocTable = Table.extend({
  renderHTML({ node, HTMLAttributes }) {
    const widths = firstRowWidths(node)
    if (!widths) return this.parent?.({ node, HTMLAttributes })
    const spec = colgroupSpec(widths)
    return ['table', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { style: spec.tableStyle }),
      ['colgroup', {}, ...spec.cols.map(style => ['col', { style }])],
      ['tbody', 0]]
  }
})

// 붙여넣기 순간 한 번 — 한글 클립보드의 셀 너비·테두리·valign 을 위 속성이 읽을 수 있는 꼴로 정리한다
const HwpPaste = Extension.create({
  name: 'hwpPaste',
  transformPastedHTML: (html) => normalizePastedHtml(html)
})

// ── 한글식 단축키 (2026-10-28) — 브라우저가 먼저 가져가지 않는 것만 (목록·이유: utils/editorShortcuts.js) ──
// priority 를 높여 기본 단축키보다 먼저 본다: Ctrl+Enter 는 표 안에서만 줄 추가, 표 밖에서는 false → 원래 동작(줄바꿈)
const HwpKeys = Extension.create({
  name: 'hwpKeys',
  priority: 1000,
  addKeyboardShortcuts() {
    const size = (dir) => () => {
      const cur = this.editor.getAttributes('textStyle').fontSize || ''
      return this.editor.chain().focus().setFontSize(stepFontSize(cur, dir)).run()
    }
    return {
      'Alt-Shift-e': size(1),   // 한글: 글자 크게
      'Alt-Shift-r': size(-1),  // 한글: 글자 작게
      'Mod-Enter': () => (this.editor.isActive('table') ? this.editor.chain().addRowAfter().run() : false)
    }
  },
  addProseMirrorPlugins() {
    const editor = this.editor
    return [new Plugin({
      key: new PluginKey('hwpCellKeys'),
      props: {
        // 한글처럼 셀 블록을 고른 채로 M = 셀 합치기, S = 셀 나누기. 셀 블록이 아닐 때는 그냥 글자다.
        // event.code(물리 키)로 본다 — 한글 자판(ㅡ·ㄴ)에서도 같은 키다.
        handleKeyDown: (view, event) => {
          if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false
          if (!(view.state.selection instanceof CellSelection)) return false
          if (event.code === 'KeyM' && editor.can().mergeCells()) { event.preventDefault(); return editor.commands.mergeCells() }
          if (event.code === 'KeyS' && editor.can().splitCell()) { event.preventDefault(); return editor.commands.splitCell() }
          return false
        }
      }
    })]
  }
})

// ── 쪽 보기의 '끝.' 자리 (2026-10-28) ──
// 인쇄는 붙임이 없으면 본문 마지막 글줄 끝에 '  끝.' 을 붙인다(docUtils.appendEndMarkHtml). 이 글자가 줄을 하나 늘리면
// 쪽 경계가 바뀌므로, 쪽 보기에서도 같은 자리에 같은 글자를 **장식(decoration)** 으로 그린다.
// 장식은 화면에만 있고 문서(getHTML·저장)에는 들어가지 않는다. 고르는 규칙은 appendEndMarkHtml 과 같다:
//   글자가 있는 마지막 글 블록(문단·제목 — 목록·인용 안의 문단 포함) 끝. 그것이 표 안이거나 없으면 본문 맨 끝에 새 문단 '끝.'
const endMarkKey = new PluginKey('docEndMark')
const inTable = (doc, pos) => {
  const $p = doc.resolve(pos)
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.spec.tableRole) return true
  return false
}
const endMarkDeco = (doc) => {
  let last = null
  doc.descendants((node, pos) => {
    if (node.isTextblock) { if (node.textContent.trim()) last = { node, pos }; return false }
    return true
  })
  if (last && !inTable(doc, last.pos)) {
    return DecorationSet.create(doc, [Decoration.widget(last.pos + last.node.nodeSize - 1, () => {
      const el = document.createElement('span')
      el.className = 'doc-endmark'
      el.contentEditable = 'false'
      el.textContent = '  끝.'
      return el
    }, { side: 1, ignoreSelection: true, key: 'endmark-inline' })])
  }
  return DecorationSet.create(doc, [Decoration.widget(doc.content.size, () => {
    const el = document.createElement('p')
    el.className = 'doc-endmark'
    el.contentEditable = 'false'
    el.textContent = '끝.'
    return el
  }, { side: 1, ignoreSelection: true, key: 'endmark-block' })])
}
const EndMark = Extension.create({
  name: 'docEndMark',
  addProseMirrorPlugins() {
    let cache = { doc: null, set: null }
    return [new Plugin({
      key: endMarkKey,
      state: {
        init: () => false,
        apply: (tr, on) => { const m = tr.getMeta(endMarkKey); return m === undefined ? on : !!m }
      },
      props: {
        decorations: (state) => {
          if (!endMarkKey.getState(state)) return null
          if (cache.doc !== state.doc) cache = { doc: state.doc, set: endMarkDeco(state.doc) }
          return cache.set
        }
      }
    })]
  }
})

// 옛 plain text 문서(줄바꿈만 있는 본문)는 문단·<br> 로 변환해야 편집기가 연다 (하위호환 — 킥오프 TDD 8)
const toEditorHtml = (raw) => {
  const v = raw || ''
  if (v && !looksLikeHtml(v)) {
    const escaped = v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return escaped.split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')
  }
  return v
}

const editor = useEditor({
  content: toEditorHtml(props.modelValue),
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      codeBlock: false,
      code: false,
      link: false   // 공문 본문에 링크 카드·자동 링크는 쓰지 않는다 (살균 규칙도 a 에 noopener 를 강제하지만 굳이 열지 않음)
    }),
    TextStyle, FontSize, Color,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Indent,
    DocTable.configure({ resizable: false }),   // 열 너비 끌기는 인쇄 폭과 어긋나기 쉬워 끈다 — 셀 병합·행열 추가만
    TableRow, DocTableHeader, DocTableCell,
    HwpPaste, HwpKeys, EndMark
  ],
  editorProps: {
    // 쪽 보기: 인쇄 시트의 본문 묶음과 같은 클래스(14px·줄높이 1.9) — 서식은 EditorPaper 가 docBodyType.css 로 입힌다.
    // 여백·최소 높이를 두지 않는다(본문 띠의 높이가 인쇄와 같아야 한다). 기본 보기는 예전 그대로다.
    attributes: {
      class: paperMode
        ? 'doc-body-html text-[14px] text-slate-900 break-words leading-[1.9] focus:outline-none'
        : 'doc-body-html focus:outline-none min-h-[360px] px-4 py-3 text-sm text-slate-800 leading-relaxed'
    }
  },
  onUpdate: ({ editor }) => emit('update:modelValue', editor.getHTML())
})

const currentFontSize = computed(() => editor.value?.getAttributes('textStyle').fontSize || '')
const currentColor = computed(() => editor.value?.getAttributes('textStyle').color || '')
const setFontSize = (v) => {
  if (!editor.value) return
  v ? editor.value.chain().focus().setFontSize(v).run() : editor.value.chain().focus().unsetFontSize().run()
}

// 쪽 보기의 '끝.' — 붙임(·요약·링크)이 없을 때만 본문 끝에 붙는다 (인쇄 sheetModel 과 같은 조건).
// 장식 상태만 바꾸는 거래(meta)라 문서가 바뀌지 않는다 → onUpdate(저장값 갱신)가 돌지 않는다.
const endMarkOn = computed(() => {
  const s = sheet.value
  return !!s && !(s.attachments?.length || s.summary || s.gdocUrl || s.snapshotFileName)
})
const syncEndMark = () => {
  const ed = editor.value
  if (!paperMode || !ed || ed.isDestroyed) return
  if (endMarkKey.getState(ed.state) === endMarkOn.value) return
  ed.view.dispatch(ed.state.tr.setMeta(endMarkKey, endMarkOn.value).setMeta('addToHistory', false))
  paperRef.value?.schedule?.()   // 끝. 이 생기거나 없어지면 줄 수가 바뀔 수 있다
}
watch([endMarkOn, editor], syncEndMark)

// 단축키 안내 창 — 바깥을 누르거나 Esc 로 닫는다
const showKeys = ref(false)
const helpEl = ref(null)
const helpBtn = ref(null)
const onDocDown = (e) => {
  if (!showKeys.value) return
  if (helpEl.value?.contains(e.target) || helpBtn.value?.contains(e.target)) return
  showKeys.value = false
}
const onDocKey = (e) => { if (e.key === 'Escape') showKeys.value = false }
onMounted(() => {
  document.addEventListener('mousedown', onDocDown)
  document.addEventListener('keydown', onDocKey)
  syncEndMark()
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocDown)
  document.removeEventListener('keydown', onDocKey)
})

defineExpose({ editor, relayout: () => paperRef.value?.relayout() })

// 외부에서 modelValue 가 바뀌면(복원·폼 초기화) 편집기에 반영한다.
// 타이핑 → onUpdate → emit → 이 watch 가 도는데 그 값은 이미 getHTML() 과 같아 setContent 를 안 부른다 (커서 튐 방지).
watch(() => props.modelValue, (v) => {
  if (!editor.value) return
  const next = toEditorHtml(v)
  if (next !== editor.value.getHTML()) editor.value.commands.setContent(next, { emitUpdate: false })
})

onBeforeUnmount(() => editor.value?.destroy())
</script>

<style scoped>
/* Tailwind @apply 는 SFC scoped 에서 @reference 가 필요해(v4) 여기선 순수 CSS 로 쓴다 */
.tb { display: inline-flex; align-items: center; justify-content: center; min-width: 32px; height: 32px; padding: 0 6px; border-radius: 6px; font-size: 13px; font-weight: 600; color: #475569; transition: background .15s, color .15s; }
.tb:hover { background: #fff; color: #0f172a; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.tb:disabled { opacity: .3; } .tb:disabled:hover { background: transparent; box-shadow: none; }
.tb.on { background: #dbeafe; color: #1d4ed8; }
.tb-select { height: 32px; border-radius: 6px; border: 1px solid #e2e8f0; background: #fff; padding: 0 6px; font-size: 12px; color: #334155; outline: none; }
.sep { width: 1px; height: 20px; background: #e2e8f0; margin: 0 4px; }

/* 편집 중 본문 — 인쇄·카드(.doc-body-html)와 같은 표기 규칙: 공백·빈 줄 보존, 표 테두리 */
.editor-body :deep(.ProseMirror) { white-space: pre-wrap; }
.editor-body :deep(p) { margin: 3px 0; }
.editor-body :deep(p:empty)::before { content: '\00a0'; }
.editor-body :deep(h1), .editor-body :deep(h2), .editor-body :deep(h3) { font-weight: 700; margin: 10px 0 4px; }
.editor-body :deep(h1) { font-size: 1.4em; } .editor-body :deep(h2) { font-size: 1.25em; } .editor-body :deep(h3) { font-size: 1.1em; }
.editor-body :deep(ul) { list-style: disc; padding-left: 1.4em; }
.editor-body :deep(ol) { list-style: decimal; padding-left: 1.4em; }
.editor-body :deep(blockquote) { border-left: 3px solid #cbd5e1; padding-left: 10px; color: #475569; margin: 6px 0; }
.editor-body :deep(hr) { border: 0; border-top: 1px solid #cbd5e1; margin: 10px 0; }
.editor-body :deep(table) { border-collapse: collapse; width: 100%; margin: 6px 0; table-layout: fixed; }
.editor-body :deep(th), .editor-body :deep(td) { border: 1px solid #cbd5e1; padding: 4px 7px; vertical-align: top; word-break: break-word; position: relative; min-width: 2em; }
.editor-body :deep(th) { background: #f1f5f9; font-weight: 700; }
/* 여러 셀 선택 표시 (셀 합치기 대상) */
.editor-body :deep(.selectedCell)::after { content: ''; position: absolute; inset: 0; background: rgba(59, 130, 246, 0.12); pointer-events: none; }
</style>
