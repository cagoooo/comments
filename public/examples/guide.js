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
for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false
  button.setAttribute('aria-live','polite')
  button.addEventListener('click',async () => {
    const text = button.parentElement.querySelector('p')
    try {
      await navigator.clipboard.writeText(text.textContent)
      button.textContent = '已複製'
    } catch {
      const selection = window.getSelection()
      selection.selectAllChildren(text)
      button.textContent = '請手動複製選取文字'
    }
    setTimeout(() => {button.textContent='複製評語'}, 3000)
  })
}

// 僅比對本機關鍵字，不記錄、回傳、儲存或顯示使用者輸入
const observation = document.querySelector('#observation')
if (observation) {
  const rules = [
    [/講話|插嘴|聊天|搶話|搶答|打斷/, '你有許多想法想分享，下次可以先把關鍵字記下來，聽完同學的話再舉手發言'],
    [/作業|功課|忘記交|忘了交|遲交|缺交|補交|漏交/, '試著每天放學前對照聯絡簿，把要交的作業放進同一個資料夾，隔天到校先拿出來繳交'],
    [/分心|發呆|不專心|恍神|注意力|東張西望|坐不住/, '先把桌上用不到的物品收好，每聽完一個步驟就動手做，完成後再看下一步'],
    [/生氣|脾氣|情緒|暴躁|哭|衝動/, '心裡不舒服時，可以先停一下，說說自己在意的是什麼，等心情平穩再一起想辦法'],
    [/吵架|打架|推人|合作|自私|人際|爭執/, '和同學意見不同時，先輪流說出自己的需要，再選一個雙方都願意試試看的做法'],
    [/不發言|不敢|害羞|沒自信|內向|安靜/, '下次討論可以先向身旁的夥伴說一句自己的想法，準備好了再和小組分享'],
    [/拖拉|拖延|慢吞吞|懶|被動|不積極|放棄/, '把手上的任務分成幾個小步驟，先挑一個能完成的部分開始，做完就打個勾'],
    [/粗心|馬虎|潦草|不仔細|漏題|算錯/, '寫完後可以先圈出題目要問的重點，再逐一檢查自己的答案，給自己一次找出疏漏的機會'],
    [/忘東忘西|丟三落四|忘記帶|忘了帶|忘帶|亂放/, '為常用的用品安排固定位置，離開教室前照著清單逐項確認，練習自己整理書包'],
    [/跟不上|學不會|成績差|落後|聽不懂|不會寫/, '先從一題熟悉的例子開始，試著圈出看不懂的地方，讓老師陪你一步一步練習'],
    [/閱讀|讀書|寫作|作文/, '讀完一小段後，試著用自己的話說出一件事，再把想到的關鍵詞串成一句話'],
    [/說謊|推卸|不負責|狡辯/, '事情發生後，試著說清楚自己做了什麼，再選一件能補救的事，讓大家看到你願意負責']
  ]
  const answer = document.querySelector('#suggestions')
  const clear = () => {
    observation.value = ''
    answer.replaceChildren()
  }
  document.querySelector('#convert').addEventListener('click', () => {
    const matches = rules.filter(([pattern]) => pattern.test(observation.value))
    const lines = matches.length ? matches.map(([, suggestion]) => suggestion)
      : ['找不到相符的說法，請改用下方的內建情境，挑一句最接近的評價']
    answer.replaceChildren(...lines.map(text => {
      const item = document.createElement('li')
      item.textContent = text
      return item
    }))
  })
  document.querySelector('#clear').addEventListener('click', () => {
    clear()
    observation.focus()
  })
  observation.addEventListener('input', () => answer.replaceChildren())
  window.addEventListener('pagehide', clear)
}
