import React from "react";
import logo from "./assets/brand/siepric-logo.svg";
import logoNegative from "./assets/brand/siepric-logo-negativo.svg";
import logoDescriptor from "./assets/brand/siepric-logo-descriptor.svg";

/**
 * Logotipo de SIEPRIC-F a partir de los archivos maestros de la identidad.
 * - "horizontal": nombre y símbolo, para encabezados y barras laterales.
 * - "descriptor": composición principal con el descriptor, para la pantalla de ingreso.
 * - negative: versión en blanco para fondos oscuros.
 */
export default function BrandLogo({ variant = "horizontal", negative = false, className = "" }) {
  const src = variant === "descriptor" ? logoDescriptor : negative ? logoNegative : logo;
  return <img className={`brand-logo ${variant} ${className}`} src={src} alt="SIEPRIC-F" />;
}
