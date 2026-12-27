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
