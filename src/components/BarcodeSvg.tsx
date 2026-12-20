import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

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
  height = 46,
  width = 1.8,
  displayValue = true,
  fontSize = 12,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        lineColor: '#0f172a',
        background: '#ffffff',
        width,
        height,
        displayValue,
        fontSize,
        fontOptions: 'bold',
        font: 'monospace',
        margin: 8,
        textMargin: 4,
      });
    } catch (err) {
      console.error('Barcode render error:', err);
    }
  }, [value, height, width, displayValue, fontSize]);

  return (
    <div
      className={`barcode-print-box inline-flex items-center justify-center bg-white rounded-lg p-1.5 overflow-hidden ${className}`}
      dir="ltr"
    >
      <svg ref={svgRef} className="max-w-full h-auto block" />
    </div>
  );
}
