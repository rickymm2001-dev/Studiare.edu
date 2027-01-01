// Una acción de un menú que abre una confirmación. El menú regresa el foco a su botón al terminar de cerrarse, y si la
// confirmación ya lo tenía se lo quita. Aquí se espera a que el menú salga de la página y entonces corre la acción
export function afterMenu(run: () => void): void {
  const wait = () => {
    if (document.querySelector('[role="menu"]')) window.setTimeout(wait, 16);
    else window.setTimeout(run, 0);
  };
  window.setTimeout(wait, 0);
}
