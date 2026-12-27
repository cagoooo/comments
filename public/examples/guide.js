const select = document.querySelector('#situation')
if (select) {
  function change() {
    const choice = select.selectedOptions[0]
    document.querySelector('#result').textContent = choice.dataset.step
    document.querySelector('#related').href = './' + choice.dataset.target + '/'
  }
  select.addEventListener('change', change)
  change()
  document.querySelector('#picker').hidden = false
}

function enableCopy(button) {
  button.hidden = false
  button.setAttribute('aria-live','polite')
  button.addEventListener('click', async () => {
    const text = button.parentElement.querySelector('p')
    try {
      await navigator.clipboard.writeText(text.textContent)
      button.textContent = '已複製'
    } catch {
      window.getSelection()?.selectAllChildren(text)
      button.textContent = '請手動複製選取文字'
    }
    setTimeout(() => { button.textContent = '複製評語' }, 3000)
  })
}
document.querySelectorAll('[data-copy]').forEach(enableCopy)

// 比對僅在本機執行，輸出只使用下方的固定片語，不回填原文
const observation = document.querySelector('#observation')
if (observation) {
  const rules = [
    [/講話|插嘴|聊天|搶話|搶答|打斷/, '輪流發言', '想分享時先記下一個詞，輪到你再說', '聽完同伴的分享再依序發言', '用餐聊天時輪流說一件今天的事'],
    [/分心|發呆|不專心|恍神|注意力|東張西望|坐不住/, '專注', '把桌上暫時用不到的東西收好', '只保留當下需要的用品，減少干擾', '和孩子一起選擇適合讀書的位置'],
    [/拖[拖拉延]|慢吞吞|懶|被動|不積極|放棄|慢慢吞吞/, '開始任務', '選一小題先動筆，完成就打勾', '將任務分段並設定開始時間', '請孩子選一項先做，約好何時開始'],
    [/忘記交|忘了交|不交|遲交|缺交|補交|漏交|沒交|未交|忘交/, '繳交作業', '把寫好的本子放進作業袋，到校先交給老師', '對照聯絡簿確認應繳項目，到校主動繳交', '睡前讓孩子自己核對明天要交的本子'],
    [/生氣|脾氣|情緒|暴躁|哭|衝動/, '調節心情', '心裡不好受時先停一停，再說出你需要什麼', '辨認情緒並練習表達需要', '在孩子平靜時討論心煩時想要哪種協助'],
    [/吵架|合作|自私|人際|爭執/, '合作', '意見不同時先問問同學在意什麼', '聆聽不同意見，再討論雙方可接受的做法', '一起安排家務分工，聽聽彼此的需要'],
    [/不發言|不敢|害羞|沒自信|內向|安靜/, '表達', '準備好時試著和身邊的同學分享一個想法', '先以兩人對談練習表達想法', '讓孩子自選話題，留些時間慢慢說'],
    [/粗心|馬虎|潦草|不仔細|漏題|算錯/, '檢查', '寫完時照著題號找找有沒有漏掉的地方', '依題號核對作答內容並檢查單位', '請孩子示範自己的檢查方法'],
    [/忘東忘西|丟三落四|忘記帶|忘了帶|忘帶|亂放/, '整理', '替常用物品找一個固定的家', '安排固定收納位置並依清單確認物品', '和孩子畫一張書包物品清單'],
    [/跟不上|學不會|成績(差|不好)|考不好|落後|聽不懂|不會寫/, '考後練習', '從一題熟悉的例子開始，把想問的地方圈起來', '選擇一個待釐清的觀念，透過例題逐步練習', '先聊一題孩子想分享的題目，再找出需要協助之處'],
    [/閱讀|讀書|寫作(?!業)|作文/, '讀寫', '讀一小段後用自己的話說說看', '摘錄關鍵詞並練習重述段落重點', '共讀一小段，再請孩子挑一個畫面說給您聽'],
    [/說謊|推卸|不負責|狡辯/, '承擔責任', '說說事情的經過，再想一件能補救的事', '依序陳述事件經過並參與後續補救', '先聽聽孩子怎麼說，再共同討論可以做的改變']
  ]
  const homework = [/作業|功課/, '安排作業', '把今天的作業列好，選第一項來做', '列出每日作業並依序完成', '和孩子討論今天的作業順序']
  const answer = document.querySelector('#suggestions')
  const feedback = document.querySelector('#feedback')
  const reset = () => {
    answer.replaceChildren()
    feedback.textContent = ''
  }
  function clear() {
    observation.value = ''
    reset()
  }
  function compare() {
    reset()
    const value = observation.value.trim()
    if (/打架|推人|霸凌|傷害|暴力|自殺|自殘/.test(value)) {
      feedback.textContent = '若涉及安全，請先確認孩子的狀況，依校內程序尋求協助，不宜直接套用評語'
      return
    }
    const matches = rules.filter(([pattern]) => pattern.test(value))
    if (!matches.length && homework[0].test(value)) matches.push(homework)
    if (!matches.length) {
      feedback.textContent = value ? '找不到相符的說法，請試試帶入範例或下方的內建情境' : '請先輸入一項觀察，或按「帶入範例」'
      return
    }
    const picked = matches.slice(0, 3)
    feedback.textContent = '本次建議方向　' + picked.map(m => m[1]).join('、') + (matches.length > 3 ? '（最多三項，其他請分次輸入）' : '')
    const join = index => picked.map(m => m[index]).join('，也可以')
    const versions = [
      ['溫暖鼓勵版', '我們一次練習一件事就好，你可以' + join(2) + '，需要幫忙時記得告訴老師'],
      ['正式成績單版', '建議' + picked.map(m => m[3]).join('、') + '，逐步培養自主學習的習慣'],
      ['親師溝通版', '您好，想和您討論下次可以試的小方法，例如' + join(4) + '，您覺得哪個做法最適合孩子呢？']
    ]
    for (const [heading, text] of versions) {
      const row = document.createElement('li')
      const title = document.createElement('h3')
      const paragraph = document.createElement('p')
      const copy = document.createElement('button')
      title.textContent = heading
      paragraph.textContent = text
      copy.type = 'button'
      copy.textContent = '複製評語'
      copy.setAttribute('aria-label', '複製' + heading)
      enableCopy(copy)
      row.append(title, paragraph, copy)
      answer.append(row)
    }
  }
  document.querySelector('#convert').addEventListener('click', compare)
  document.querySelector('#demo').addEventListener('click', () => {
    observation.value = '上課愛講話，常常不專心，作業拖拖拉拉'
    compare()
  })
  document.querySelector('#clear').addEventListener('click', () => {
    clear()
    observation.focus()
  })
  observation.addEventListener('input', reset)
  window.addEventListener('pagehide', clear)
}
