import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { sanitizeBarcodeValue } from '../lib/barcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  displayValue?: boolean;
  fontSize?: number;
  className?: string;
}

export default function BarcodeSvg({
  value,
  height = 52,
  width = 2.0,
  displayValue = true,
  fontSize = 13,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const safeValue = sanitizeBarcodeValue(value || '');

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Always clear previous bars before rendering so invalid inputs never show stale codes
    svg.innerHTML = '';
    if (!safeValue) return;
    try {
      JsBarcode(svg, safeValue, {
        format: 'CODE128',
        lineColor: '#000000',
        background: '#ffffff',
        width,
        height,
        displayValue,
        fontSize,
        fontOptions: 'bold',
        font: 'monospace',
        margin: 18,
        marginLeft: 20,
        marginRight: 20,
        textMargin: 5,
      });
    } catch (err) {
      console.error('Barcode render error:', err);
    }
  }, [safeValue, height, width, displayValue, fontSize]);

  return (
    <div
      className={`barcode-print-box inline-flex items-center justify-center bg-white rounded-lg px-2.5 py-1.5 overflow-hidden ${className}`}
      dir="ltr"
    >
      <svg ref={svgRef} className="max-w-full h-auto block" />
    </div>
  );
}
