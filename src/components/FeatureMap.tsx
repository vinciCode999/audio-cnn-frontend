import { getColor } from "~/lib/colors";

const FeatureMap = ({
  data,
  title,
  internal,
  spectrogram,
}: {
  data: number[][];
  title: string;
  internal?: boolean;
  spectrogram?: boolean;
}) => {
  if (!data?.length || !data[0]?.length) return null;

  const mapHeight = data.length;
  const mapWidth = data[0].length;

  const absMax = data
    .flat()
    .reduce((acc, val) => Math.max(acc, Math.abs(val ?? 0)), 0);

  return (
    <div className="w-full text-center">
      <div
        className={`mx-auto overflow-hidden rounded-lg border shadow-sm transition
          ${internal ? "border-stone-200 bg-white/60" : "border-stone-200 bg-white/70"}`}
      >
        <svg
          viewBox={`0 0 ${mapWidth} ${mapHeight}`}
          preserveAspectRatio="none"
          className={`block
            ${
              internal
                ? "w-full max-w-[8rem]"
                : spectrogram
                ? "w-full object-contain"
                : "w-full max-h-[300px] max-w-[500px] object-contain"
            }`}
        >
          {data.flatMap((row, i) =>
            row.map((value, j) => {
              const normalizedValues = absMax === 0 ? 0 : value / absMax;
              const [r, g, b] = getColor(normalizedValues);
              return (
                <rect
                  key={`${i}-${j}`}
                  x={j}
                  y={i}
                  width={1}
                  height={1}
                  fill={`rgb(${r},${g},${b})`}
                />
              );
            })
          )}
        </svg>
      </div>
      <p className="mt-1 text-xs text-stone-500">{title}</p>
    </div>
  );
};

export default FeatureMap;