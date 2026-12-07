const input = document.getElementById("folder");
const status = document.getElementById("status");

// The helper owns the setting, so it is read from and written to it directly.
async function ask(message) {
  status.textContent = "";
  try {
    const reply = await browser.runtime.sendNativeMessage("takenote", message);
    if (!reply.ok) throw new Error(reply.error);
    return reply;
  } catch (error) {
    status.textContent = `Error: ${error.message}`;
    return null;
  }
}

document.getElementById("browse").addEventListener("click", async () => {
  const reply = await ask({ type: "pick_folder" });
  if (reply?.folder) {
    input.value = reply.folder;
    status.textContent = "Press Save to use this folder.";
  }
});

document.getElementById("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const reply = await ask({ type: "set_folder", folder: input.value });
  if (reply) {
    input.value = reply.folder;
    status.textContent = "Saved. New references will go here.";
  }
});

ask({ type: "get_folder" }).then((reply) => {
  if (reply) input.value = reply.folder;
});
