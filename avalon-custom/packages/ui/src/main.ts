// The application and its styles are loaded after this tiny entry module.
// Keeping bootstrap out of the HTML entrypoint makes first-load bytes depend
// on the requested route instead of the whole application graph.
void import('./bootstrap').catch((error: Error) => {
  const root = document.querySelector<HTMLElement>('#app');
  if (root) root.dataset.prerenderError = error.message;
  console.error(error);
});
