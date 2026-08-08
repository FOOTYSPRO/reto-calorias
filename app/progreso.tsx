import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BarChart, LineChart } from 'react-native-chart-kit';
import { supabase } from '../supabase';

const screenWidth = Dimensions.get('window').width - 40;

export default function ProgresoScreen() {
  const router = useRouter();
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [usuarioId, setUsuarioId] = useState<string | null>(null);
  const [historialPeso, setHistorialPeso] = useState<any[]>([]);
  const [historialComidas, setHistorialComidas] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [refrescando, setRefrescando] = useState(false);
  const [vista, setVista] = useState<'semana' | 'mes'>('semana');
  const [modoOscuro, setModoOscuro] = useState(false);

  useEffect(() => {
    (async () => {
      const id = await AsyncStorage.getItem('reto_grupo_id');
      if (!id) {
        router.replace('/');
        return;
      }
      await cargarUsuarios(id);
    })();
  }, []);

  useEffect(() => {
    if (usuarioId) cargarProgreso(usuarioId);
  }, [usuarioId]);

  const cargarUsuarios = async (id: string) => {
    const { data } = await supabase.from('usuarios').select('*').eq('grupo_id', id);
    if (data && data.length > 0) {
      setUsuarios(data);
      setUsuarioId((actual) => actual || data[0].id);
    } else {
      setCargando(false);
    }
  };

  const cargarProgreso = async (id: string) => {
    setCargando(true);
    const { data: pesoData } = await supabase
      .from('historial_peso')
      .select('*')
      .eq('usuario_id', id)
      .order('creado_en', { ascending: true });
    setHistorialPeso(pesoData || []);

    const { data: comidasData } = await supabase
      .from('comidas')
      .select('*')
      .eq('usuario_id', id)
      .order('creado_en', { ascending: true });
    setHistorialComidas(comidasData || []);

    setCargando(false);
    setRefrescando(false);
  };

  const onRefresh = async () => {
    if (!usuarioId) return;
    setRefrescando(true);
    await cargarProgreso(usuarioId);
  };

  const usuarioActual = usuarios.find((u) => u.id === usuarioId);
  const objetivoCalorias = usuarioActual?.objetivo_calorias;

  // --- Agregación diaria (vista "semana": últimos 7 días) ---
  const caloriasPorDia: Record<string, number> = {};
  historialComidas.forEach((c) => {
    const dia = new Date(c.creado_en).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
    caloriasPorDia[dia] = (caloriasPorDia[dia] || 0) + c.calorias;
  });

  // --- Agregación semanal (vista "mes": últimas semanas, año-semana ISO simplificada) ---
  const caloriasPorSemana: Record<string, { total: number; dias: number; etiqueta: string }> = {};
  historialComidas.forEach((c) => {
    const fecha = new Date(c.creado_en);
    const inicioSemana = new Date(fecha);
    inicioSemana.setDate(fecha.getDate() - fecha.getDay());
    const clave = inicioSemana.toISOString().slice(0, 10);
    const etiqueta = inicioSemana.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
    if (!caloriasPorSemana[clave]) caloriasPorSemana[clave] = { total: 0, dias: 0, etiqueta };
    caloriasPorSemana[clave].total += c.calorias;
  });
  // contar días distintos por semana para la media
  const diasPorSemana: Record<string, Set<string>> = {};
  historialComidas.forEach((c) => {
    const fecha = new Date(c.creado_en);
    const inicioSemana = new Date(fecha);
    inicioSemana.setDate(fecha.getDate() - fecha.getDay());
    const clave = inicioSemana.toISOString().slice(0, 10);
    if (!diasPorSemana[clave]) diasPorSemana[clave] = new Set();
    diasPorSemana[clave].add(fecha.toLocaleDateString('es-ES'));
  });

  const usarVistaSemana = vista === 'semana';
  const etiquetasGrafica = usarVistaSemana
    ? Object.keys(caloriasPorDia).slice(-7)
    : Object.keys(caloriasPorSemana).slice(-8).map((k) => caloriasPorSemana[k].etiqueta);
  const valoresGrafica = usarVistaSemana
    ? Object.keys(caloriasPorDia).slice(-7).map((d) => caloriasPorDia[d])
    : Object.keys(caloriasPorSemana).slice(-8).map((k) => Math.round(caloriasPorSemana[k].total / (diasPorSemana[k]?.size || 1)));
  const coloresBarras = valoresGrafica.map((v) => (objetivoCalorias && v > objetivoCalorias ? () => '#B71C1C' : () => '#FF5252'));

  const diasPeso = historialPeso.slice(-10).map((p) =>
    new Date(p.creado_en).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })
  );
  const valoresPeso = historialPeso.slice(-10).map((p) => p.peso_kg);

  const t = modoOscuro ? stylesOscuro : ({} as any);

  const chartConfig = {
    backgroundGradientFrom: modoOscuro ? '#1E1E1E' : '#fff',
    backgroundGradientTo: modoOscuro ? '#1E1E1E' : '#fff',
    color: (opacity = 1) => `rgba(255, 82, 82, ${opacity})`,
    labelColor: (opacity = 1) => modoOscuro ? `rgba(245,245,245,${opacity})` : `rgba(51,51,51,${opacity})`,
    decimalPlaces: 1,
  };

  return (
    <ScrollView
      style={[styles.container, t.container]}
      contentContainerStyle={{ paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={refrescando} onRefresh={onRefresh} colors={['#FF5252']} tintColor="#FF5252" />}
    >
      <TouchableOpacity style={styles.toggleModoBtn} onPress={() => setModoOscuro(!modoOscuro)}>
        <Text style={{ fontSize: 20 }}>{modoOscuro ? '☀️' : '🌙'}</Text>
      </TouchableOpacity>
      <Text style={[styles.title, t.text]}>Progreso 📈</Text>

      <View style={styles.selectorContainer}>
        {usuarios.map((u) => (
          <TouchableOpacity key={u.id} style={[styles.userBtn, usuarioId === u.id && styles.userBtnActivo]} onPress={() => setUsuarioId(u.id)}>
            <Text style={[styles.userBtnText, usuarioId === u.id && { color: 'white' }]}>{u.nombre}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {cargando ? (
        <ActivityIndicator size="large" color="#FF5252" style={{ marginTop: 40 }} />
      ) : (
        <>
          <Text style={[styles.sectionTitle, t.text]}>Evolución del peso</Text>
          {valoresPeso.length > 1 ? (
            <LineChart
              data={{ labels: diasPeso, datasets: [{ data: valoresPeso }] }}
              width={screenWidth}
              height={220}
              chartConfig={chartConfig}
              bezier
              style={styles.chart}
            />
          ) : (
            <Text style={[styles.emptyText, t.textMuted]}>Todavía no hay suficientes registros de peso.</Text>
          )}

          <View style={styles.filaTituloConToggle}>
            <Text style={[styles.sectionTitle, t.text, { marginBottom: 0 }]}>Calorías {usarVistaSemana ? 'por día' : 'media semanal'}</Text>
            <View style={styles.vistaToggle}>
              <TouchableOpacity style={[styles.vistaBtn, usarVistaSemana && styles.vistaBtnActivo]} onPress={() => setVista('semana')}>
                <Text style={usarVistaSemana ? styles.vistaTextoActivo : styles.vistaTexto}>Semana</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.vistaBtn, !usarVistaSemana && styles.vistaBtnActivo]} onPress={() => setVista('mes')}>
                <Text style={!usarVistaSemana ? styles.vistaTextoActivo : styles.vistaTexto}>Mes</Text>
              </TouchableOpacity>
            </View>
          </View>
          {objetivoCalorias && <Text style={[styles.leyenda, t.textMuted]}>🔴 Barra roja = por encima del objetivo ({objetivoCalorias} kcal)</Text>}

          {valoresGrafica.length > 0 ? (
            <BarChart
              data={{ labels: etiquetasGrafica, datasets: [{ data: valoresGrafica, colors: coloresBarras }] }}
              width={screenWidth}
              height={220}
              chartConfig={chartConfig}
              yAxisLabel=""
              yAxisSuffix=" kcal"
              withCustomBarColorFromData
              flatColor
              style={styles.chart}
            />
          ) : (
            <Text style={[styles.emptyText, t.textMuted]}>Todavía no hay comidas registradas.</Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9', paddingTop: 60, paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#333', textAlign: 'center', marginBottom: 20 },
  toggleModoBtn: { position: 'absolute', top: 60, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'white', justifyContent: 'center', alignItems: 'center', elevation: 2, zIndex: 10 },
  selectorContainer: { flexDirection: 'row', gap: 10, marginBottom: 20, flexWrap: 'wrap' },
  userBtn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#F0F0F0', alignItems: 'center' },
  userBtnActivo: { backgroundColor: '#FF5252' },
  userBtnText: { fontSize: 15, fontWeight: '600', color: '#666' },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginTop: 10, marginBottom: 10 },
  filaTituloConToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  vistaToggle: { flexDirection: 'row', backgroundColor: '#F0F0F0', borderRadius: 8, padding: 3 },
  vistaBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6 },
  vistaBtnActivo: { backgroundColor: '#FF5252' },
  vistaTexto: { color: '#666', fontSize: 13, fontWeight: '600' },
  vistaTextoActivo: { color: 'white', fontSize: 13, fontWeight: '600' },
  leyenda: { fontSize: 12, color: '#999', marginTop: 4, marginBottom: 4 },
  chart: { borderRadius: 15, marginBottom: 20, marginTop: 10 },
  emptyText: { color: '#999', textAlign: 'center', marginBottom: 20 }
});

const stylesOscuro = StyleSheet.create({
  container: { backgroundColor: '#121212' },
  text: { color: '#F5F5F5' },
  textMuted: { color: '#9A9A9A' },
});