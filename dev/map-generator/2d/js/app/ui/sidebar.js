// Remembers which settings groups and sprite cards are folded.
function rememberFold(details, key) {
      try {
        var saved = localStorage.getItem(key);
        if (saved !== null) {
          details.open = saved !== "1";
        }
      } catch (error) {}
      details.addEventListener("toggle", function() {
        try {
          localStorage.setItem(key, details.open ? "0" : "1");
        } catch (error) {}
      });
    }

    function initSidebarSections() {
      document.querySelectorAll("[data-sidebar-section]").forEach(function(section) {
        rememberFold(section, "mapGenerator.sidebar." + section.dataset.sidebarSection);
      });
    }

    function initSpriteToolCards() {
      document.querySelectorAll(".sprite-card[data-sprite-type-id]").forEach(function(card) {
        rememberFold(card, "mapGenerator.spriteCard." + card.dataset.spriteTypeId);
      });
    }

    // A file button shows the name of the file it was given.
    function showFileName(input, name) {
      var label = input && input.closest(".tool-drop");
      if (!label) {
        return;
      }
      var text = label.querySelector("strong");
      text.dataset.empty = text.dataset.empty || text.textContent;
      text.textContent = name || text.dataset.empty;
      label.title = name || "";
    }

    function setStatus(id, message, tone) {
      var status = document.getElementById(id);
      status.textContent = message;
      status.dataset.tone = tone || "";
      status.hidden = !message;
    }

    function initFileButtons() {
      document.querySelector(".tool-side").addEventListener("change", function(event) {
        if (event.target.type === "file" && event.target.files[0]) {
          showFileName(event.target, event.target.files[0].name);
        }
      });
    }
