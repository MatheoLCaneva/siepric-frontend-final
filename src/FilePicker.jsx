import React from "react";

/** Selector de archivo con el estilo de la aplicación. El input real queda dentro, oculto a la vista. */
export default function FilePicker({ inputRef, accept, file, onChange }) {
  return (
    <label className="file-picker">
      <input ref={inputRef} className="visually-hidden" type="file" accept={accept} onChange={onChange} />
      <span className="button secondary">Elegir archivo</span>
      <span className={`file-name ${file ? "" : "empty"}`}>{file ? file.name : "Ningún archivo seleccionado"}</span>
    </label>
  );
}
