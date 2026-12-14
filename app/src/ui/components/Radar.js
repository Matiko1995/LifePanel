const React = require('react');
const { View, Text, StyleSheet } = require('react-native');
const Svg = require('react-native-svg').default;
const { Polygon, Line, Circle } = require('react-native-svg');
const { C } = require('../theme');

/**
 * 六维雷达图。
 * 用 RN Text 画标签（而不是 SVG Text），Android 上的字体渲染更稳。
 */
function Radar({ data, size }) {
  const s = size || 260;
  const cx = s / 2;
  const cy = s / 2;
  const rad = s * 0.33;
  const labelR = s * 0.45;
  const n = data.length;

  const point = (i, v) => {
    const a = (-90 + (360 / n) * i) * (Math.PI / 180);
    const r = rad * (Math.max(0, Math.min(100, v)) / 100);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const ring = (ratio) =>
    data
      .map((_, i) => {
        const a = (-90 + (360 / n) * i) * (Math.PI / 180);
        const r = rad * ratio;
        return (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1);
      })
      .join(' ');

  const shape = data
    .map((d, i) => {
      const [x, y] = point(i, d.value);
      return x.toFixed(1) + ',' + y.toFixed(1);
    })
    .join(' ');

  return (
    <View style={{ width: s, height: s, alignSelf: 'center' }}>
      <Svg width={s} height={s}>
        {[0.2, 0.4, 0.6, 0.8, 1].map((r, idx) => (
          <Polygon
            key={'r' + idx}
            points={ring(r)}
            fill="none"
            stroke={r === 1 ? '#39465C' : '#242E3D'}
            strokeWidth={1}
          />
        ))}
        {data.map((d, i) => {
          const a = (-90 + (360 / n) * i) * (Math.PI / 180);
          return (
            <Line
              key={'ax' + d.key}
              x1={cx}
              y1={cy}
              x2={cx + rad * Math.cos(a)}
              y2={cy + rad * Math.sin(a)}
              stroke="#243044"
              strokeWidth={1}
              strokeDasharray="2,4"
            />
          );
        })}
        <Polygon points={shape} fill="rgba(76,141,255,0.14)" stroke="#8FB6FF" strokeWidth={1.6} strokeLinejoin="round" />
        {data.map((d, i) => {
          const [x, y] = point(i, d.value);
          return <Circle key={'d' + d.key} cx={x} cy={y} r={3.4} fill={d.color} stroke={C.bg} strokeWidth={1.5} />;
        })}
      </Svg>
      {data.map((d, i) => {
        const a = (-90 + (360 / n) * i) * (Math.PI / 180);
        const lx = cx + labelR * Math.cos(a);
        const ly = cy + labelR * Math.sin(a);
        const inactive = d.inactive;
        return (
          <View
            key={'l' + d.key}
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 72,
              left: lx - 36,
              top: ly - 9,
              alignItems: 'center',
            }}
          >
            <Text
              style={[
                styles.label,
                { color: inactive ? '#3E4A5E' : C.text2 },
              ]}
              numberOfLines={1}
            >
              {d.name}
              <Text style={[styles.value, { color: inactive ? '#3E4A5E' : d.color }]}> {Math.round(d.value)}</Text>
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 11.5, letterSpacing: 0.2 },
  value: { fontSize: 12.5, fontWeight: '700' },
});

module.exports = Radar;
