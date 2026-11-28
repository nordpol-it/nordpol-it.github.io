(function () {
  "use strict";
  var app = document.getElementById("app"), locked = document.getElementById("locked"), quiz = document.getElementById("quiz");
  var next = document.getElementById("next"), done = document.getElementById("done");
  NPFlow.requireLogin(function () {
    app.classList.remove("hidden");
    if (!(NPFlow.progress.get("flappy") && NPFlow.progress.get("rain"))) { locked.classList.remove("hidden"); return; }
    quiz.classList.remove("hidden");
    NPFlow.renderQuestions(document.getElementById("questions"), function () {
      NPFlow.progress.set("questions", true);
      done.classList.remove("hidden"); next.classList.remove("hidden");
    });
  });
  next.addEventListener("click", function () { NPFlow.go("../frei/"); });
})();
