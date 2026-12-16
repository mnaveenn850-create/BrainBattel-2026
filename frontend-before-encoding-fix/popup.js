/* =====================================
   BRAIN BATTEL - COMMON POPUP SYSTEM
===================================== */

(function () {

    function createPopup(options) {

        return new Promise((resolve) => {

            const {
                type = "info",
                title = "BRAIN BATTEL",
                message = "",
                input = false,
                defaultValue = "",
                confirm = false
            } = options;

            const icons = {
                success: "✅",
                error: "❌",
                warning: "⚠️",
                info: "ℹ️",
                confirm: "❓",
                input: "✏️"
            };

            const titles = {
                success: "Success",
                error: "Error",
                warning: "Warning",
                info: "Information",
                confirm: "Confirmation",
                input: "Enter Details"
            };

            const overlay = document.createElement("div");
            overlay.className = "bb-popup-overlay";

            const popup = document.createElement("div");
            popup.className = "bb-popup";

            const icon = document.createElement("div");
            icon.className = "bb-popup-icon";
            icon.textContent = icons[type] || icons.info;

            const heading = document.createElement("div");
            heading.className = "bb-popup-title";
            heading.textContent = title || titles[type] || "BRAIN BATTEL";

            const text = document.createElement("div");
            text.className = "bb-popup-message";
            text.textContent = message;

            const actions = document.createElement("div");
            actions.className = "bb-popup-actions";

            let inputField = null;

            if (input) {

                inputField = document.createElement("input");
                inputField.className = "bb-popup-input";
                inputField.type = "text";
                inputField.value = defaultValue;
                inputField.maxLength = 100;
                inputField.placeholder = "Enter here...";

                popup.appendChild(icon);
                popup.appendChild(heading);
                popup.appendChild(text);
                popup.appendChild(inputField);

            } else {

                popup.appendChild(icon);
                popup.appendChild(heading);
                popup.appendChild(text);

            }

            function close(value) {
                overlay.remove();
                document.removeEventListener("keydown", handleKey);
                resolve(value);
            }

            function handleKey(event) {

                if (event.key === "Escape") {
                    close(confirm || input ? false : undefined);
                }

                if (event.key === "Enter" && (confirm || input)) {
                    close(input ? inputField.value : true);
                }

            }

            if (confirm || input) {

                const cancelButton = document.createElement("button");
                cancelButton.className =
                    "bb-popup-btn bb-popup-secondary";
                cancelButton.textContent = "Cancel";

                cancelButton.onclick = () => close(false);

                actions.appendChild(cancelButton);

            }

            const okButton = document.createElement("button");
            okButton.className = "bb-popup-btn bb-popup-primary";
            okButton.textContent = confirm || input ? "Continue" : "OK";

            okButton.onclick = () => {

                if (input) {
                    close(inputField.value);
                } else if (confirm) {
                    close(true);
                } else {
                    close(undefined);
                }

            };

            actions.appendChild(okButton);
            popup.appendChild(actions);
            overlay.appendChild(popup);
            document.body.appendChild(overlay);

            document.addEventListener("keydown", handleKey);

            if (inputField) {
                inputField.focus();
                inputField.select();
            } else {
                okButton.focus();
            }

        });

    }

    window.bbAlert = function (message, type = "info") {

        return createPopup({
            type,
            message
        });

    };

    window.bbConfirm = function (message) {

        return createPopup({
            type: "confirm",
            message,
            confirm: true
        });

    };

    window.bbPrompt = function (message, defaultValue = "") {

        return createPopup({
            type: "input",
            message,
            input: true,
            defaultValue
        });

    };

})();