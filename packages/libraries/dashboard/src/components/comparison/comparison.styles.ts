export const comparisonRules = [
  String.raw`
  .openui-dashboard-rowchart {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .openui-dashboard-rowchart-rows {
    flex: 1 1 auto;
    display: grid;
    gap: 6px;
    align-content: space-between;
  }
  .openui-dashboard-dumbbell {
    --openui-dashboard-dumbbell-columns: minmax(110px, 0.8fr) 3fr 130px;
  }
  /* Too narrow for the name beside the track: it takes its own line above it. */
  @container (max-width: 480px) {
    .openui-dashboard-dumbbell {
      --openui-dashboard-dumbbell-columns: 0px 1fr 130px;
    }
    .openui-dashboard-dumbbell .openui-dashboard-hrow > :first-child {
      grid-column: 1 / -1;
    }
  }
  /* His stylesheet raises a ranked list that opens its card onto the subtitle's line
     (margin-top: -32px), then cancels it whenever the card has a .card-controls element. Every
     Card renders that toolbar, so in his library the list never rises; it isn't ported. */
`,
] as const;
