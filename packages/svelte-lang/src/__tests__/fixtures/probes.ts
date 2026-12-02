// Render and mount counts of the Box test component, by label.
export const probes = {
  renders: {} as Record<string, number>,
  mounts: 0,
  unmounts: 0,
  reset() {
    this.renders = {};
    this.mounts = 0;
    this.unmounts = 0;
  },
};
