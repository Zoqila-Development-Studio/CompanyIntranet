import type { ReactNode } from "react";

/** The same authorised lanes use a semantic table in either axis orientation. */
export default function BookingTimetableFrame({
  horizontal,
  count,
  extent,
  unitSize,
  labelWidth,
  laneCount,
  labelName,
  axisName = "Time",
  rowLabelsBothSides,
  columnLabelsBothEnds,
  labels,
  renderLabel,
  renderLane,
}: {
  horizontal: boolean;
  count: number;
  extent: number;
  unitSize: number;
  labelWidth: number;
  laneCount: number;
  labelName: string;
  axisName?: string;
  rowLabelsBothSides: boolean;
  columnLabelsBothEnds: boolean;
  labels: string[];
  renderLabel: (index: number) => ReactNode;
  renderLane: (index: number) => ReactNode;
}) {
  const sides = rowLabelsBothSides ? 2 : 1;
  const timeLabels = () => (
    <div className="mrbs-time-labels" style={{ height: extent }}>
      {labels.map((label, index) => (
        <span
          key={index}
          title={label}
          style={{ top: index * unitSize, height: unitSize }}
        >
          {label}
        </span>
      ))}
    </div>
  );
  const header = () => (
    <tr>
      <th className="mrbs-time-heading" scope="col">
        {horizontal ? labelName : axisName}
      </th>
      {horizontal
        ? labels.map((label, index) => (
            <th
              key={index}
              title={label}
              scope="col"
              className="mrbs-slot-heading"
            >
              {label}
            </th>
          ))
        : Array.from({ length: laneCount }, (_, index) => (
            <th key={index} scope="col" className="mrbs-column-heading">
              {renderLabel(index)}
            </th>
          ))}
      {rowLabelsBothSides && (
        <th className="mrbs-time-heading mrbs-last-label" scope="col">
          {horizontal ? labelName : axisName}
        </th>
      )}
    </tr>
  );
  return (
    <table
      className={`mrbs-timetable${horizontal ? " mrbs-horizontal" : ""}`}
      aria-label="Room availability by time"
      data-calendar-orientation={horizontal ? "horizontal" : "vertical"}
      data-calendar-units={axisName === "Period" ? "periods" : "time"}
      style={{
        minWidth: horizontal
          ? sides * labelWidth + extent
          : sides * labelWidth + laneCount * 130,
        ...(horizontal ? { width: sides * labelWidth + extent } : {}),
      }}
    >
      <colgroup>
        <col style={{ width: labelWidth }} />
        {Array.from({ length: horizontal ? count : laneCount }, (_, index) => (
          <col
            key={index}
            style={horizontal ? { width: unitSize } : undefined}
          />
        ))}
        {rowLabelsBothSides && <col style={{ width: labelWidth }} />}
      </colgroup>
      <thead>{header()}</thead>
      <tbody>
        {horizontal ? (
          Array.from({ length: laneCount }, (_, index) => (
            <tr key={index}>
              <th scope="row" className="mrbs-lane-heading mrbs-column-heading">
                {renderLabel(index)}
              </th>
              <td className="mrbs-time-column-cell" colSpan={count}>
                {renderLane(index)}
              </td>
              {rowLabelsBothSides && (
                <th
                  scope="row"
                  className="mrbs-lane-heading mrbs-column-heading mrbs-last-label"
                >
                  {renderLabel(index)}
                </th>
              )}
            </tr>
          ))
        ) : (
          <tr>
            <th scope="row" className="mrbs-time-label-cell">
              {timeLabels()}
            </th>
            {Array.from({ length: laneCount }, (_, index) => (
              <td key={index} className="mrbs-time-column-cell">
                {renderLane(index)}
              </td>
            ))}
            {rowLabelsBothSides && (
              <th scope="row" className="mrbs-time-label-cell mrbs-last-label">
                {timeLabels()}
              </th>
            )}
          </tr>
        )}
      </tbody>
      {columnLabelsBothEnds && <tfoot>{header()}</tfoot>}
    </table>
  );
}
