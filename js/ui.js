(function () {
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function renderRankList(id, rows, mapper) {
    const list = document.getElementById(id);
    if (!list) return;
    list.innerHTML = "";
    if (!rows.length) {
      const li = document.createElement("li");
      li.textContent = "暂无记录";
      list.appendChild(li);
      return;
    }
    rows.forEach((row) => {
      const li = document.createElement("li");
      li.textContent = mapper(row);
      list.appendChild(li);
    });
  }

  function showCountdown(id, seconds, done) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("hidden");
    let left = seconds;
    el.textContent = left;
    const timer = setInterval(() => {
      left--;
      if (left <= 0) {
        clearInterval(timer);
        el.classList.add("hidden");
        done();
      } else {
        el.textContent = left;
      }
    }, 1000);
  }

  window.UI = { setText, renderRankList, showCountdown };
})();
