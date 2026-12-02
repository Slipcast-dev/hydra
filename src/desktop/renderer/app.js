const THEME_ORDER = ['auto', 'light', 'dark']
const THEME_LABELS = {
  auto: 'Авто',
  light: 'Светлая',
  dark: 'Тёмная',
}

const views = {
  input: document.getElementById('view-input'),
  probing: document.getElementById('view-probing'),
  picking: document.getElementById('view-picking'),
  downloading: document.getElementById('view-downloading'),
  done: document.getElementById('view-done'),
  error: document.getElementById('view-error'),
}

const backBtn = document.getElementById('back-btn')
const versionBadge = document.getElementById('version-badge')
const themeBtn = document.getElementById('theme-btn')
const updateBanner = document.getElementById('update-banner')
const updateBannerText = document.getElementById('update-banner-text')
const hero = document.getElementById('hero')

const urlForm = document.getElementById('url-form')
const urlInput = document.getElementById('url-input')
const inputWarning = document.getElementById('input-warning')
const clipboardBanner = document.getElementById('clipboard-banner')
const clipboardPreview = document.getElementById('clipboard-preview')
const clipboardPasteBtn = document.getElementById('clipboard-paste-btn')
const openFolderBtn = document.getElementById('open-folder-btn')
const folderPathEl = document.getElementById('folder-path')
const pickFolderBtn = document.getElementById('pick-folder-btn')
const historyBlock = document.getElementById('history-block')
const historyList = document.getElementById('history-list')

const probingUrlEl = document.getElementById('probing-url')
const probingStatusEl = document.getElementById('probing-status')
const cancelProbeBtn = document.getElementById('cancel-probe-btn')

const mediaThumb = document.getElementById('media-thumb')
const mediaTitle = document.getElementById('media-title')
const mediaSubtitle = document.getElementById('media-subtitle')
const choicesList = document.getElementById('choices-list')
const startDownloadBtn = document.getElementById('start-download-btn')

const downloadTitleEl = document.getElementById('download-title')
const progressFill = document.getElementById('progress-fill')
const progressPercent = document.getElementById('progress-percent')
const downloadMetaEl = document.getElementById('download-meta')
const cancelDownloadBtn = document.getElementById('cancel-download-btn')

const doneFilepathEl = document.getElementById('done-filepath')
const revealFileBtn = document.getElementById('reveal-file-btn')
const downloadMoreBtn = document.getElementById('download-more-btn')

const errorMessageEl = document.getElementById('error-message')
const retryBtn = document.getElementById('retry-btn')

let currentView = 'input'
let currentTheme = 'auto'
let clipboardUrl = null
let currentProbe = null
let selectedChoiceIndex = 0
let lastFilepath = ''
let lastSubmittedUrl = ''

function isHttpUrl(value) {
  try {
    const parsed = new URL(value.trim())
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function setThemeUI(mode) {
  currentTheme = mode
  document.documentElement.dataset.theme = mode
  themeBtn.textContent = `Тема: ${THEME_LABELS[mode] ?? 'Авто'}`
}

function showView(name) {
  currentView = name
  for (const [key, section] of Object.entries(views)) {
    section.classList.toggle('hidden', key !== name)
  }
  backBtn.classList.toggle('hidden', name === 'input')
  hero.classList.toggle('hidden', name === 'picking')
}

function setWarning(message) {
  if (!message) {
    inputWarning.textContent = ''
    inputWarning.classList.add('hidden')
  } else {
    inputWarning.textContent = message
    inputWarning.classList.remove('hidden')
  }
}

function updateClipboardBanner() {
  const show = Boolean(clipboardUrl) && urlInput.value.trim() === ''
  clipboardBanner.classList.toggle('hidden', !show)
  if (show) {
    clipboardPreview.textContent = clipboardUrl
  }
}

function setMetaSpinner(message) {
  const spinner = document.createElement('span')
  spinner.className = 'spinner'
  spinner.setAttribute('aria-hidden', 'true')
  const text = document.createElement('span')
  text.textContent = message
  downloadMetaEl.replaceChildren(spinner, text)
}

function renderHistory(entries) {
  historyList.replaceChildren()
  const visible = entries.slice(0, 6)
  historyBlock.classList.toggle('hidden', visible.length === 0)
  for (const entry of visible) {
    const li = document.createElement('li')
    li.className = 'history-item'

    const info = document.createElement('div')
    info.className = 'history-info'

    const badge = document.createElement('span')
    badge.className = 'history-platform'
    badge.textContent = entry.platformLabel

    const urlSpan = document.createElement('span')
    urlSpan.className = 'history-url'
    urlSpan.textContent = entry.url

    info.append(badge, urlSpan)

    const repeatBtn = document.createElement('button')
    repeatBtn.type = 'button'
    repeatBtn.className = 'secondary-btn'
    repeatBtn.textContent = 'Открыть'
    repeatBtn.addEventListener('click', event => {
      event.stopPropagation()
      void startProbe(entry.url)
    })

    li.addEventListener('click', () => {
      void startProbe(entry.url)
    })
    li.append(info, repeatBtn)
    historyList.append(li)
  }
}

function renderChoices(choices) {
  choicesList.replaceChildren()
  selectedChoiceIndex = 0

  for (const choice of choices) {
    const li = document.createElement('li')
    li.className = `choice-item${choice.index === selectedChoiceIndex ? ' selected' : ''}`
    li.setAttribute('role', 'option')
    li.setAttribute('aria-selected', choice.index === selectedChoiceIndex ? 'true' : 'false')

    const left = document.createElement('span')
    left.className = 'choice-left'
    const icon = choice.kind === 'audio' ? '♪' : '▶'
    left.textContent = `${icon} ${choice.label}`

    li.append(left)
    li.addEventListener('click', () => {
      selectChoice(choice.index)
    })
    li.addEventListener('dblclick', () => {
      selectChoice(choice.index)
      void startDownload()
    })
    choicesList.append(li)
  }
}

function selectChoice(index) {
  selectedChoiceIndex = index
  const items = choicesList.querySelectorAll('.choice-item')
  items.forEach((item, i) => {
    const active = i === index
    item.classList.toggle('selected', active)
    item.setAttribute('aria-selected', active ? 'true' : 'false')
  })
}

function resetToInput(preserveUrl = false) {
  setWarning('')
  if (!preserveUrl) {
    urlInput.value = ''
  }
  currentProbe = null
  showView('input')
  updateClipboardBanner()
  urlInput.focus()
}

function formatError(err) {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '')
}

async function startProbe(rawUrl) {
  const trimmed = rawUrl.trim()
  if (!isHttpUrl(trimmed)) {
    setWarning('Это не похоже на ссылку — вставьте полный URL (https://...)')
    return
  }

  setWarning('')
  lastSubmittedUrl = trimmed
  urlInput.value = trimmed
  probingUrlEl.textContent = trimmed
  probingStatusEl.textContent = 'подготовка…'
  showView('probing')

  try {
    const result = await window.hydra.probe(trimmed)
    currentProbe = result
    mediaTitle.textContent = result.title

    const parts = [result.platformLabel]
    if (result.duration) parts.push(result.duration)
    if (result.uploader) parts.push(result.uploader)
    mediaSubtitle.textContent = parts.join(' · ')

    if (result.thumbnail) {
      mediaThumb.src = result.thumbnail
      mediaThumb.classList.remove('hidden')
    } else {
      mediaThumb.removeAttribute('src')
      mediaThumb.classList.add('hidden')
    }

    renderChoices(result.choices)
    showView('picking')
  } catch (err) {
    const message = formatError(err)
    if (message.includes('отменена')) {
      resetToInput(true)
      return
    }
    errorMessageEl.textContent = message
    showView('error')
  }
}

async function startDownload() {
  if (!currentProbe) return
  const chosen = currentProbe.choices[selectedChoiceIndex]
  if (!chosen) return

  downloadTitleEl.textContent = `${currentProbe.title} · ${chosen.label}`
  progressFill.classList.remove('indeterminate')
  progressFill.style.width = '0%'
  progressPercent.textContent = '0%'
  setMetaSpinner('запуск загрузки…')
  showView('downloading')

  try {
    const result = await window.hydra.download(chosen.index)
    lastFilepath = result.filepath
    doneFilepathEl.textContent = result.displayFilepath
    renderHistory(result.history)
    showView('done')
  } catch (err) {
    const message = formatError(err)
    if (message.includes('отменена')) {
      resetToInput(true)
      return
    }
    errorMessageEl.textContent = message
    showView('error')
  }
}

mediaThumb.addEventListener('error', () => {
  mediaThumb.classList.add('hidden')
})

urlForm.addEventListener('submit', event => {
  event.preventDefault()
  void startProbe(urlInput.value)
})

urlInput.addEventListener('input', () => {
  setWarning('')
  updateClipboardBanner()
})

clipboardPasteBtn.addEventListener('click', () => {
  if (!clipboardUrl) return
  urlInput.value = clipboardUrl
  updateClipboardBanner()
  urlInput.focus()
})

pickFolderBtn.addEventListener('click', async () => {
  const res = await window.hydra.pickFolder()
  if (res) {
    folderPathEl.textContent = res.displayOutDir
  }
})

openFolderBtn.addEventListener('click', () => {
  void window.hydra.openFolder()
})

themeBtn.addEventListener('click', async () => {
  const next = THEME_ORDER[(THEME_ORDER.indexOf(currentTheme) + 1) % THEME_ORDER.length]
  const updated = await window.hydra.setTheme(next)
  setThemeUI(updated.themeMode)
})

backBtn.addEventListener('click', async () => {
  if (currentView === 'probing' || currentView === 'downloading') {
    await window.hydra.cancel()
    resetToInput(true)
  } else {
    resetToInput(false)
  }
})

cancelProbeBtn.addEventListener('click', async () => {
  await window.hydra.cancel()
  resetToInput(true)
})

cancelDownloadBtn.addEventListener('click', async () => {
  await window.hydra.cancel()
  resetToInput(true)
})

startDownloadBtn.addEventListener('click', () => {
  void startDownload()
})

revealFileBtn.addEventListener('click', () => {
  if (lastFilepath) {
    void window.hydra.revealFile(lastFilepath)
  }
})

downloadMoreBtn.addEventListener('click', () => {
  resetToInput(false)
})

retryBtn.addEventListener('click', () => {
  resetToInput(Boolean(lastSubmittedUrl))
  if (lastSubmittedUrl) {
    urlInput.value = lastSubmittedUrl
  }
})

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (currentView === 'probing' || currentView === 'downloading') {
      void window.hydra.cancel().then(() => resetToInput(true))
    } else if (currentView !== 'input') {
      resetToInput(false)
    }
    return
  }

  if (currentView === 'picking' && currentProbe) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      selectChoice(Math.min(currentProbe.choices.length - 1, selectedChoiceIndex + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      selectChoice(Math.max(0, selectedChoiceIndex - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      void startDownload()
    }
  }
})

window.addEventListener('focus', async () => {
  if (currentView === 'input') {
    clipboardUrl = await window.hydra.checkClipboard()
    updateClipboardBanner()
  }
})

window.hydra.onProbeStatus(status => {
  probingStatusEl.textContent = status
})

window.hydra.onDownloadProgress(progress => {
  const partText = progress.totalParts > 1 ? `Часть ${progress.part + 1}/${progress.totalParts}` : ''
  const parts = []
  if (partText) parts.push(partText)

  if (progress.percent !== null) {
    progressFill.classList.remove('indeterminate')
    progressFill.style.width = `${progress.percent}%`
    progressPercent.textContent = `${progress.percent}%`
    if (progress.speedLabel) parts.push(progress.speedLabel)
    if (progress.etaLabel) parts.push(`осталось ${progress.etaLabel}`)
  } else {
    progressFill.classList.add('indeterminate')
    progressPercent.textContent = '…'
    parts.push(progress.downloadedLabel)
    if (progress.speedLabel) parts.push(progress.speedLabel)
  }

  downloadMetaEl.textContent = parts.join(' · ') || 'загрузка…'
})

window.hydra.onDownloadProcessing(() => {
  progressFill.classList.remove('indeterminate')
  progressFill.style.width = '100%'
  progressPercent.textContent = '100%'
  setMetaSpinner('обработка и сборка файла…')
})

window.hydra.onDownloadRefreshing(() => {
  progressFill.classList.remove('indeterminate')
  progressFill.style.width = '0%'
  progressPercent.textContent = '0%'
  setMetaSpinner('ссылка устарела — получаем новую…')
})

window.hydra.onUpdateStatus(event => {
  if (!event || event.phase === 'idle' || !event.message) {
    updateBanner.classList.add('hidden')
    updateBanner.classList.remove('is-success', 'is-error')
    updateBannerText.textContent = ''
    return
  }
  updateBanner.classList.toggle('is-error', event.phase === 'error')
  updateBannerText.textContent = event.message
  updateBanner.classList.toggle('is-success', event.phase === 'updated' || event.phase === 'restarting')
  updateBanner.classList.remove('hidden')
})

async function init() {
  const data = await window.hydra.getInit()
  versionBadge.textContent = `v${data.version}`
  setThemeUI(data.settings.themeMode)
  folderPathEl.textContent = data.displayOutDir
  clipboardUrl = data.clipboardUrl
  renderHistory(data.history)
  updateClipboardBanner()
  urlInput.focus()
}

void init()
