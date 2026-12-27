// Puts a copy button on every command. Without this file the commands are still there to select.
for (const block of document.querySelectorAll('pre.command')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Copy';
    button.setAttribute('aria-live', 'polite');
    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(block.querySelector('code').textContent.trim());
            button.textContent = 'Copied';
        } catch {
            getSelection().selectAllChildren(block.querySelector('code'));
            button.textContent = 'Selected';
        }
        setTimeout(() => { button.textContent = 'Copy'; }, 2000);
    });
    block.append(button);
}
