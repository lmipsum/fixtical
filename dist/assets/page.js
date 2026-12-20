// Copies an address on tap and says so for a moment; without it the address can still be selected.
for (const button of document.querySelectorAll(".copy")) {
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
    } catch {
      return;
    }
    button.classList.add("copied");
    setTimeout(() => button.classList.remove("copied"), 1500);
  });
}

// The page switcher opens the chosen page, only ever one of this site's; without it the <noscript> links do.
for (const select of document.querySelectorAll(".pages select")) {
  select.addEventListener("change", () => {
    const page = new URL(select.value, location.href);
    if (page.origin === location.origin) location.assign(page.href);
  });
}
