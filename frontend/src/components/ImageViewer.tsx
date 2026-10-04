import React, { useCallback, useRef, useEffect, useState } from 'react';
import type { Landmark } from '../services/api';
import { ZoomIn, ZoomOut, RotateCcw, Maximize2, Eye, Tag, Crosshair, Move3D } from 'lucide-react';

interface ImageViewerProps {
  imageUrl: string | null;
  landmarks: Landmark[];
  selectedLandmarkId: number | null;
  onSelectLandmark: (id: number | null) => void;
  imageWidth: number;
  imageHeight: number;
  onUpdateLandmark?: (id: number, x: number, y: number) => void;
}

export const ImageViewer: React.FC<ImageViewerProps> = ({
  imageUrl,
  landmarks,
  selectedLandmarkId,
  onSelectLandmark,
  imageWidth,
  imageHeight,
  onUpdateLandmark,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [draggedLandmarkId, setDraggedLandmarkId] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const reviewMode = Boolean(onUpdateLandmark);

  const [showPoints, setShowPoints] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);

  const imgRef = useRef<HTMLImageElement | null>(null);

  // Load Image
  const handleFitToScreen = useCallback(() => {
    if (!containerRef.current || !imageWidth || !imageHeight) {
      setZoom(1.0);
      setPan({ x: 0, y: 0 });
      return;
    }
    const containerW = containerRef.current.clientWidth - 40;
    const containerH = containerRef.current.clientHeight - 40;
    const scale = Math.min(containerW / imageWidth, containerH / imageHeight, 1.0);
    setZoom(scale);
    setPan({ x: 0, y: 0 });
  }, [imageWidth, imageHeight]);

  useEffect(() => {
    if (!imageUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageUrl;
    img.onload = () => {
      imgRef.current = img;
      handleFitToScreen();
    };
  }, [imageUrl, handleFitToScreen]);

  // Re-fit the source image when its available viewport changes (orientation,
  // split-screen, or a desktop window resize). Scrolling never changes zoom.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !imageUrl || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(handleFitToScreen);
    });
    observer.observe(container);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frame); };
  }, [imageUrl, handleFitToScreen]);

  // Render Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgRef.current || !imageWidth || !imageHeight) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = imageWidth * zoom;
    canvas.height = imageHeight * zoom;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw main X-ray radiograph
    ctx.drawImage(imgRef.current, 0, 0, canvas.width, canvas.height);

    // Render Landmark Overlays
    if (showPoints && landmarks.length > 0) {
      const placedLabels: Array<{ left: number; top: number; right: number; bottom: number }> = [];
      const orderedLandmarks = [...landmarks].sort((a, b) => Number(b.id === selectedLandmarkId) - Number(a.id === selectedLandmarkId));
      orderedLandmarks.forEach((lm) => {
        const cx = lm.x * zoom;
        const cy = lm.y * zoom;
        const isSelected = lm.id === selectedLandmarkId;

        // Keep the point palette consistent; review cues are stated in plain language in the list.
        let pointColor = lm.confidence < 0.5 ? '#f0b768' : '#72c9ff';

        if (isSelected) {
          pointColor = '#b6aaff'; // Lavender active
        }

        // Draw Outer Ring for selected point
        if (isSelected) {
          ctx.beginPath();
          ctx.arc(cx, cy, 12 * Math.max(0.8, zoom), 0, 2 * Math.PI);
          ctx.fillStyle = 'rgba(169, 155, 255, 0.24)';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#b6aaff';
          ctx.stroke();
        }

        // Draw Landmark Point Dot
        ctx.beginPath();
          ctx.arc(cx, cy, isSelected ? 6 : 5, 0, 2 * Math.PI);
        ctx.fillStyle = pointColor;
        ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#101018';
        ctx.stroke();

        // Draw Landmark Label
        if (showLabels || isSelected) {
          const text = isSelected ? `${String(lm.id).padStart(2, '0')} · ${lm.symbol}` : lm.symbol;
          ctx.font = `${isSelected ? '700' : '600'} 13px Helvetica, Arial, sans-serif`;
          const labelWidth = Math.ceil(ctx.measureText(text).width) + 14;
          const labelHeight = 23;
          const verticalReach = labelHeight + 7;
          const horizontalReach = labelWidth + 10;
          const candidatePositions = [
            { left: cx + 10, top: cy - verticalReach },
            { left: cx + 10, top: cy + 7 },
            { left: cx - horizontalReach, top: cy - verticalReach },
            { left: cx - horizontalReach, top: cy + 7 },
            { left: cx - labelWidth / 2, top: cy - labelHeight - 12 },
            { left: cx - labelWidth / 2, top: cy + 12 },
            { left: cx + 15, top: cy - verticalReach * 2 },
            { left: cx + 15, top: cy + verticalReach },
            { left: cx - horizontalReach - 5, top: cy - verticalReach * 2 },
            { left: cx - horizontalReach - 5, top: cy + verticalReach },
            { left: cx + 25, top: cy - labelHeight / 2 },
            { left: cx - labelWidth - 25, top: cy - labelHeight / 2 },
            { left: cx - labelWidth / 2, top: cy - verticalReach * 2 },
            { left: cx - labelWidth / 2, top: cy + verticalReach },
          ];
          for (let ring = 2; ring <= 5; ring += 1) {
            const xReach = horizontalReach * ring;
            const yReach = verticalReach * ring;
            candidatePositions.push(
              { left: cx + xReach, top: cy - labelHeight / 2 },
              { left: cx - xReach - labelWidth, top: cy - labelHeight / 2 },
              { left: cx - labelWidth / 2, top: cy - yReach },
              { left: cx - labelWidth / 2, top: cy + yReach },
              { left: cx + xReach, top: cy - yReach },
              { left: cx + xReach, top: cy + yReach },
              { left: cx - xReach - labelWidth, top: cy - yReach },
              { left: cx - xReach - labelWidth, top: cy + yReach },
            );
          }
          const candidates = candidatePositions.map((candidate) => ({
            left: Math.max(3, Math.min(canvas.width - labelWidth - 3, candidate.left)),
            top: Math.max(3, Math.min(canvas.height - labelHeight - 3, candidate.top)),
          }));
          const label = candidates.find((candidate) => placedLabels.every((placed) =>
            candidate.left + labelWidth + 3 < placed.left || candidate.left > placed.right + 3 ||
            candidate.top + labelHeight + 3 < placed.top || candidate.top > placed.bottom + 3,
          )) ?? candidates[0];
          placedLabels.push({ left: label.left, top: label.top, right: label.left + labelWidth, bottom: label.top + labelHeight });

          const edgeX = Math.max(label.left, Math.min(cx, label.left + labelWidth));
          const edgeY = Math.max(label.top, Math.min(cy, label.top + labelHeight));
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(edgeX, edgeY);
          ctx.strokeStyle = isSelected ? '#d4caff' : 'rgba(231,225,255,.78)';
          ctx.lineWidth = isSelected ? 1.7 : 1.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(label.left, label.top, labelWidth, labelHeight, 5);
          ctx.fillStyle = isSelected ? 'rgba(58,43,100,.98)' : 'rgba(11,9,20,.94)';
          ctx.fill();
          ctx.lineWidth = isSelected ? 2 : 1.3;
          ctx.strokeStyle = isSelected ? '#c5b6ff' : pointColor;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, label.left + 7, label.top + labelHeight / 2 + .5);
        }
      });
    }
  }, [landmarks, selectedLandmarkId, zoom, showPoints, showLabels, imageWidth, imageHeight]);

  // Handle Canvas Mouse Interaction for Point Selection & Pan
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!canvasRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = (e.clientX - rect.left) / zoom;
    const mouseY = (e.clientY - rect.top) / zoom;

    // Check if clicked near a landmark (hit test 15px radius)
    let clickedLandmarkId: number | null = null;
    for (const lm of landmarks) {
      const dist = Math.hypot(lm.x - mouseX, lm.y - mouseY);
      if (dist <= 15 / zoom) {
        clickedLandmarkId = lm.id;
        break;
      }
    }

    if (clickedLandmarkId !== null) {
      onSelectLandmark(clickedLandmarkId);
      if (reviewMode && onUpdateLandmark) {
        setDraggedLandmarkId(clickedLandmarkId);
        setIsDragging(true);
      }
    } else {
      onSelectLandmark(null);
      setIsDragging(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDragging) return;
    if (draggedLandmarkId !== null && onUpdateLandmark && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const nextX = Math.max(0, Math.min(imageWidth, (e.clientX - rect.left) / zoom));
      const nextY = Math.max(0, Math.min(imageHeight, (e.clientY - rect.top) / zoom));
      onUpdateLandmark(draggedLandmarkId, Math.round(nextX), Math.round(nextY));
      return;
    }
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDragging(false);
    setDraggedLandmarkId(null);
  };

  return (
    <section className="surface-card rounded-2xl overflow-hidden flex flex-col h-full min-h-[460px] sm:min-h-[560px]">
      {/* Top Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between px-4 py-3 bg-slate-950/45 border-b border-white/10 gap-2">
        <div className="flex items-center space-x-1.5">
          <span className="hidden sm:inline-flex items-center gap-1.5 mr-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400"><Crosshair className="w-3.5 h-3.5 text-cyan-300" /> Overlay viewer</span>
          <span aria-live="polite" className={`rounded-md border px-2.5 py-1.5 text-[10px] font-medium ${reviewMode ? 'border-[#65568f] bg-[#30294b] text-[#d0c7ff]' : 'border-white/10 bg-gray-800/70 text-gray-400'}`}>{reviewMode ? 'Correction active' : 'Selection only'}</span>
          <button
            onClick={() => setZoom((z) => Math.min(z + 0.15, 3.0))}
            aria-label="Zoom in"
            className="p-1.5 rounded-md bg-gray-800/80 hover:bg-gray-700 text-gray-300 hover:text-white border border-white/10 text-xs flex items-center gap-1 transition-all"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(z - 0.15, 0.2))}
            aria-label="Zoom out"
            className="p-1.5 rounded-md bg-gray-800/80 hover:bg-gray-700 text-gray-300 hover:text-white border border-white/10 text-xs flex items-center gap-1 transition-all"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleFitToScreen}
            aria-label="Fit to Screen"
            className="p-1.5 rounded-md bg-gray-800/80 hover:bg-gray-700 text-gray-300 hover:text-white border border-white/10 text-xs flex items-center gap-1 transition-all"
            title="Fit to Screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="text-[11px]">Fit</span>
          </button>
          <button
            onClick={() => {
              setZoom(1.0);
              setPan({ x: 0, y: 0 });
            }}
            aria-label="Reset View"
            className="p-1.5 rounded-md bg-gray-800/80 hover:bg-gray-700 text-gray-300 hover:text-white border border-white/10 text-xs flex items-center gap-1 transition-all"
            title="Reset View"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="text-[11px]">Reset</span>
          </button>
          <span className="text-[11px] font-mono text-gray-400 pl-2">
            {Math.round(zoom * 100)}%
          </span>
        </div>

        <div className="flex items-center space-x-1.5">
          <button
            onClick={() => setShowPoints(!showPoints)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 border transition-all ${
              showPoints
                ? 'bg-blue-600/20 text-blue-400 border-blue-500/40'
                : 'bg-gray-800/50 text-gray-400 border-white/10 hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Points
          </button>

          <button
            onClick={() => setShowLabels(!showLabels)}
            aria-pressed={showLabels}
            aria-label={showLabels ? 'Hide landmark labels' : 'Show landmark labels'}
            className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 border transition-all ${
              showLabels
                ? 'bg-blue-600/20 text-blue-400 border-blue-500/40'
                : 'bg-gray-800/50 text-gray-400 border-white/10 hover:text-white'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            Labels
          </button>

        </div>
      </div>

      {/* Main Viewport Container */}
      <div
        ref={containerRef}
        className="relative flex-1 bg-[#060a12] flex items-center justify-center overflow-hidden min-h-[400px] sm:min-h-[500px]"
      >
        {!imageUrl ? (
          <div className="text-center p-8 max-w-sm text-slate-500">
            <div className="w-16 h-16 rounded-2xl bg-blue-400/[0.06] border border-blue-300/15 flex items-center justify-center mx-auto"><Crosshair className="w-7 h-7 text-blue-300/70" /></div>
            <p className="eyebrow mt-5 text-blue-300/80">Viewer ready</p>
            <h3 className="mt-2 text-base font-semibold text-slate-200">Your analysis appears here</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">Choose a sample or upload a lateral cephalometric X-ray to see landmark predictions overlaid on the image.</p>
          </div>
        ) : (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px)`,
              transition: isDragging ? 'none' : 'transform 0.1s ease-out',
            }}
            className={isDragging ? 'cursor-grabbing' : 'cursor-grab'}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="Cephalometric X-ray with predicted landmark overlay"
              role="img"
              style={{ touchAction: 'none' }}
              className="block rounded-sm border border-white/10 shadow-2xl"
            />
          </div>
        )}
        {imageUrl && <div className="absolute left-4 bottom-4 rounded-xl border border-white/10 bg-slate-950/75 backdrop-blur-md px-3 py-2 text-[10px] shadow-xl">
          <div className="flex items-center gap-3 text-slate-200"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sky-300" /> Landmark</span><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Review placement</span></div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-slate-300"><Move3D className="w-3.5 h-3.5" /> {reviewMode ? 'Drag a point to adjust · Use zoom controls to magnify' : 'Drag to pan · Select a point · Use zoom controls'}</div>
        </div>}
      </div>
    </section>
  );
};
