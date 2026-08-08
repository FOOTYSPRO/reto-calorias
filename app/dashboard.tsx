import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker from '@react-native-community/datetimepicker';
import { decode } from 'base64-arraybuffer';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Image, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const ID_RECORDATORIO = 'recordatorio-diario-reto-calorias';

export default function DashboardScreen() {
  const router = useRouter();
  const [grupoId, setGrupoId] = useState<string | null>(null);
  const [usuarios, setUsuarios] = useState<any[]>([]);
  const [historialComidas, setHistorialComidas] = useState<any[]>([]);

  const [cargando, setCargando] = useState(true);
  const [subiendo, setSubiendo] = useState(false);
  const [refrescando, setRefrescando] = useState(false);
  const [paginaDiario, setPaginaDiario] = useState(1);
  const [hayMasComidas, setHayMasComidas] = useState(true);
  const [cargandoMas, setCargandoMas] = useState(false);
  const TAMANO_PAGINA = 15;

  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [comidaEditando, setComidaEditando] = useState<any | null>(null);

  const [historialReciente, setHistorialReciente] = useState<any[]>([]);
  const [contadorComidas, setContadorComidas] = useState<Record<string, number>>({});
  const [modoOscuro, setModoOscuro] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const [recordatorioActivo, setRecordatorioActivo] = useState(false);
  const [horaRecordatorio, setHoraRecordatorio] = useState(new Date(new Date().setHours(21, 0, 0, 0)));
  const [mostrarPickerRecordatorio, setMostrarPickerRecordatorio] = useState(false);

  const [fotoUri, setFotoUri] = useState<string | null>(null);
  const [fotoBase64, setFotoBase64] = useState<string | null>(null);
  const [descripcion, setDescripcion] = useState('');
  const [caloriasComida, setCaloriasComida] = useState('');
  const [proteinasComida, setProteinasComida] = useState('');
  const [grasasComida, setGrasasComida] = useState('');
  const [carbosComida, setCarbosComida] = useState('');
  const [usuarioSeleccionado, setUsuarioSeleccionado] = useState<string | null>(null);
  const [fechaSeleccionada, setFechaSeleccionada] = useState(new Date());
  const [mostrarPicker, setMostrarPicker] = useState(false);

  // ESTADOS DEL BUSCADOR HÍBRIDO
  const [queryBuscador, setQueryBuscador] = useState('');
  const [resultadosBusqueda, setResultadosBusqueda] = useState<any[]>([]);
  const [buscandoAlimentos, setBuscandoAlimentos] = useState(false);
  const [tipoBusqueda, setTipoBusqueda] = useState<'super' | 'casero'>('super');

  useEffect(() => {
    let canalSupabase: any;

    const iniciarDashboard = async () => {
      const id = await AsyncStorage.getItem('reto_grupo_id');
      if (!id) return router.replace('/');
      setGrupoId(id);
      await cargarDatos(id);

      canalSupabase = supabase
        .channel('cambios-en-comidas')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'comidas' }, () => {
          cargarDatos(id);
        })
        .subscribe();
    };
    iniciarDashboard();
    cargarRecordatorioGuardado();
    return () => { if (canalSupabase) supabase.removeChannel(canalSupabase); };
  }, []);

  const cargarRecordatorioGuardado = async () => {
    const activo = await AsyncStorage.getItem('recordatorio_activo');
    const horaGuardada = await AsyncStorage.getItem('recordatorio_hora');
    if (activo === 'true' && horaGuardada) {
      setRecordatorioActivo(true);
      const [h, m] = horaGuardada.split(':').map(Number);
      setHoraRecordatorio(new Date(new Date().setHours(h, m, 0, 0)));
    }
  };

  const programarRecordatorio = async (hora: Date) => {
    const permiso = await Notifications.requestPermissionsAsync();
    if (permiso.status !== 'granted') {
      Alert.alert('Permiso denegado', 'Activa las notificaciones en los ajustes del teléfono para poder recibir el recordatorio.');
      return;
    }
    await Notifications.cancelScheduledNotificationAsync(ID_RECORDATORIO).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: ID_RECORDATORIO,
      content: { title: '¿Ya has registrado tus comidas? 🍽️', body: 'No olvides apuntar lo que has comido hoy en El Marcador.', sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: hora.getHours(), minute: hora.getMinutes() },
    });
    await AsyncStorage.setItem('recordatorio_activo', 'true');
    await AsyncStorage.setItem('recordatorio_hora', `${hora.getHours()}:${hora.getMinutes()}`);
    setRecordatorioActivo(true);
    setHoraRecordatorio(hora);
    Alert.alert('Recordatorio activado ⏰', `Te avisaremos cada día a las ${hora.getHours().toString().padStart(2, '0')}:${hora.getMinutes().toString().padStart(2, '0')}.`);
  };

  const desactivarRecordatorio = async () => {
    await Notifications.cancelScheduledNotificationAsync(ID_RECORDATORIO).catch(() => {});
    await AsyncStorage.setItem('recordatorio_activo', 'false');
    setRecordatorioActivo(false);
  };

  const alternarRecordatorio = () => {
    if (recordatorioActivo) {
      desactivarRecordatorio();
    } else {
      setMostrarPickerRecordatorio(true);
    }
  };

  const cargarDatos = async (id: string) => {
    const { data: usersData } = await supabase.from('usuarios').select('*').eq('grupo_id', id);
    setUsuarios(usersData || []);
    const idsUsuarios = (usersData || []).map((u) => u.id);
    if (idsUsuarios.length === 0) {
      setHistorialComidas([]); setHistorialReciente([]); setCargando(false); setRefrescando(false); return;
    }
    const { data: comidasData } = await supabase.from('comidas').select('*').in('usuario_id', idsUsuarios).order('creado_en', { ascending: false }).range(0, TAMANO_PAGINA - 1);
    setHistorialComidas(comidasData || []);
    setPaginaDiario(1);
    setHayMasComidas((comidasData || []).length === TAMANO_PAGINA);

    // Últimos 30 días, para calcular rachas
    const hace30dias = new Date();
    hace30dias.setDate(hace30dias.getDate() - 30);
    const { data: recientes } = await supabase.from('comidas').select('usuario_id, calorias, creado_en').in('usuario_id', idsUsuarios).gte('creado_en', hace30dias.toISOString());
    setHistorialReciente(recientes || []);

    // Nº total de comidas registradas por usuario, para logros
    const conteos: Record<string, number> = {};
    await Promise.all((usersData || []).map(async (u) => {
      const { count } = await supabase.from('comidas').select('id', { count: 'exact', head: true }).eq('usuario_id', u.id);
      conteos[u.id] = count || 0;
    }));
    setContadorComidas(conteos);

    setCargando(false);
    setRefrescando(false);
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  };

  const cargarMasComidas = async () => {
    if (!grupoId || cargandoMas || !hayMasComidas) return;
    setCargandoMas(true);
    const { data: usersData } = await supabase.from('usuarios').select('id').eq('grupo_id', grupoId);
    const idsUsuarios = (usersData || []).map((u) => u.id);
    const desde = paginaDiario * TAMANO_PAGINA;
    const hasta = desde + TAMANO_PAGINA - 1;
    const { data: masComidas } = await supabase.from('comidas').select('*').in('usuario_id', idsUsuarios).order('creado_en', { ascending: false }).range(desde, hasta);
    setHistorialComidas((actual) => [...actual, ...(masComidas || [])]);
    setPaginaDiario((p) => p + 1);
    setHayMasComidas((masComidas || []).length === TAMANO_PAGINA);
    setCargandoMas(false);
  };

  const onRefresh = async () => {
    if (!grupoId) return;
    setRefrescando(true);
    await cargarDatos(grupoId);
  };

  const hoy = new Date().toLocaleDateString('es-ES');
  const calcularCaloriasRestantes = (usuarioId: string, limiteBasal: number) => {
    const caloriasConsumidas = historialComidas.filter((c) => c.usuario_id === usuarioId && new Date(c.creado_en).toLocaleDateString('es-ES') === hoy).reduce((total, c) => total + c.calorias, 0);
    return (limiteBasal || 0) - caloriasConsumidas;
  };
  const calcularMacrosConsumidos = (usuarioId: string) => {
    return historialComidas.filter((c) => c.usuario_id === usuarioId && new Date(c.creado_en).toLocaleDateString('es-ES') === hoy).reduce((acc, c) => ({ proteinas: acc.proteinas + (c.proteinas_g || 0), grasas: acc.grasas + (c.grasas_g || 0), carbohidratos: acc.carbohidratos + (c.carbohidratos_g || 0) }), { proteinas: 0, grasas: 0, carbohidratos: 0 });
  };

  const calcularRacha = (usuarioId: string, limiteBasal: number) => {
    if (!limiteBasal) return 0;
    let racha = 0;
    for (let i = 0; i < 30; i++) {
      const fecha = new Date();
      fecha.setDate(fecha.getDate() - i);
      const fechaStr = fecha.toLocaleDateString('es-ES');
      const comidasDia = historialReciente.filter((c) => c.usuario_id === usuarioId && new Date(c.creado_en).toLocaleDateString('es-ES') === fechaStr);
      if (comidasDia.length === 0) {
        if (i === 0) continue; // hoy puede que aún no haya registrado nada, no rompe la racha
        break;
      }
      const total = comidasDia.reduce((s: number, c: any) => s + c.calorias, 0);
      if (total <= limiteBasal) racha++;
      else break;
    }
    return racha;
  };

  const obtenerLogros = (totalComidas: number, racha: number) => {
    const logros: string[] = [];
    if (totalComidas >= 10) logros.push('🥉');
    if (totalComidas >= 50) logros.push('🥈');
    if (totalComidas >= 100) logros.push('🥇');
    if (racha >= 3) logros.push('🔥');
    if (racha >= 7) logros.push('⭐');
    return logros;
  };

  const ranking = [...usuarios]
    .map((u) => ({ ...u, racha: calcularRacha(u.id, u.objetivo_calorias) }))
    .sort((a, b) => b.racha - a.racha);
  const medallaPorPosicion = (usuarioId: string) => {
    const pos = ranking.findIndex((u) => u.id === usuarioId);
    return pos === 0 && ranking[0]?.racha > 0 ? '🥇' : pos === 1 && ranking[1]?.racha > 0 ? '🥈' : pos === 2 && ranking[2]?.racha > 0 ? '🥉' : null;
  };

  // --- LA MAGIA DEL BUSCADOR HÍBRIDO MEJORADO ---
  const buscarAlimentoEnAPI = async () => {
    if (!queryBuscador.trim()) return;
    setBuscandoAlimentos(true);
    setResultadosBusqueda([]);

    try {
      if (tipoBusqueda === 'super') {
        const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(queryBuscador)}&search_simple=1&action=process&json=1&page_size=10`;
        const respuesta = await fetch(url);
        if (!respuesta.ok) throw new Error('El buscador de productos no responde ahora mismo.');
        const datos = await respuesta.json();
        const productos = (datos.products || []).map((p: any) => ({
          nombre: p.product_name || p.generic_name,
          marca: p.brands,
          calorias: p.nutriments?.['energy-kcal_100g'],
          proteinas: p.nutriments?.['proteins_100g'],
          grasas: p.nutriments?.['fat_100g'],
          carbohidratos: p.nutriments?.['carbohydrates_100g'],
          imagen: p.image_front_small_url
        })).filter((p: any) => p.nombre && p.calorias);
        setResultadosBusqueda(productos);
        if(productos.length === 0) Alert.alert('Sin resultados', 'Prueba con otra palabra o usa la pestaña Casero.');
      
      } else {
        const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;

        if (!GEMINI_API_KEY) {
          Alert.alert('Falta la clave de IA', 'No se ha configurado EXPO_PUBLIC_GEMINI_API_KEY.');
          setBuscandoAlimentos(false);
          return;
        }

        const prompt = `Estima las calorías y macronutrientes para 1 ración normal (aprox 300g) de: "${queryBuscador}". Devuelve los números como enteros.`;

        const respuesta = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            contents: [{ parts: [{ text: prompt }] }],
            // ESTO FUERZA A LA IA A DEVOLVER SOLO EL JSON, SIN TEXTO EXTRA
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: {
                type: "OBJECT",
                properties: {
                  nombre: { type: "STRING" },
                  calorias: { type: "INTEGER" },
                  proteinas: { type: "INTEGER" },
                  grasas: { type: "INTEGER" },
                  carbohidratos: { type: "INTEGER" }
                },
                required: ["nombre", "calorias", "proteinas", "grasas", "carbohidratos"]
              }
            }
          })
        });

        const datos = await respuesta.json();
        
        // Si Google nos bloquea por mala clave, lanzamos su error exacto
        if (datos.error) {
          throw new Error(`Google dice: ${datos.error.message}`);
        }
        if (!datos.candidates || !datos.candidates[0]?.content?.parts?.[0]?.text) {
          throw new Error('La IA no ha devuelto una respuesta válida. Prueba a reformular el plato.');
        }

        const textoIA = datos.candidates[0].content.parts[0].text;
        let estimacion;
        try {
          estimacion = JSON.parse(textoIA);
        } catch {
          throw new Error('No se pudo interpretar la respuesta de la IA. Inténtalo de nuevo.');
        }
        
        estimacion.esCasero = true;
        setResultadosBusqueda([estimacion]);
      }
    } catch (error: any) {
      const esErrorDeRed = error instanceof TypeError;
      Alert.alert('Error técnico', esErrorDeRed ? 'No hay conexión a internet. Revisa tu wifi o datos.' : (error.message || 'Error desconocido al conectar.'));
    } finally {
      setBuscandoAlimentos(false);
    }
  };

  const seleccionarAlimentoDeLaAPI = (producto: any) => {
    setDescripcion(producto.marca ? `${producto.nombre} (${producto.marca})` : producto.nombre);
    setCaloriasComida(producto.calorias ? String(Math.round(producto.calorias)) : '');
    setProteinasComida(producto.proteinas ? String(Math.round(producto.proteinas)) : '');
    setGrasasComida(producto.grasas ? String(Math.round(producto.grasas)) : '');
    setCarbosComida(producto.carbohidratos ? String(Math.round(producto.carbohidratos)) : '');
    setResultadosBusqueda([]);
    setQueryBuscador('');
  };
  // ----------------------------------------

  const obtenerUrlImagen = (ruta: string) => { return supabase.storage.from('comidas').getPublicUrl(ruta).data.publicUrl; };
  const abrirCamara = async () => {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return Alert.alert('Permiso denegado', 'Activa el acceso a la cámara en los ajustes del teléfono para hacer fotos.');
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.3, base64: true });
    if (!r.canceled && r.assets[0].base64) { setFotoUri(r.assets[0].uri); setFotoBase64(r.assets[0].base64); }
    setMostrarFormulario(true);
  };
  const abrirGaleria = async () => {
    const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!p.granted) return Alert.alert('Permiso denegado', 'Activa el acceso a tus fotos en los ajustes del teléfono para elegir una imagen.');
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.3, base64: true });
    if (!r.canceled && r.assets[0].base64) { setFotoUri(r.assets[0].uri); setFotoBase64(r.assets[0].base64); }
    setMostrarFormulario(true);
  };
  const elegirOrigenFoto = () => { Alert.alert('Añadir comida', '¿Cómo quieres registrarlo?', [{ text: '📷 Cámara', onPress: abrirCamara }, { text: '🖼️ Galería', onPress: abrirGaleria }, { text: '✏️ Sin foto', onPress: () => setMostrarFormulario(true) }, { text: 'Cancelar', style: 'cancel' }]); };
  const editarComida = (comida: any) => { setComidaEditando(comida); setDescripcion(comida.descripcion); setCaloriasComida(String(comida.calorias)); setProteinasComida(comida.proteinas_g ? String(comida.proteinas_g) : ''); setGrasasComida(comida.grasas_g ? String(comida.grasas_g) : ''); setCarbosComida(comida.carbohidratos_g ? String(comida.carbohidratos_g) : ''); setUsuarioSeleccionado(comida.usuario_id); setFechaSeleccionada(new Date(comida.creado_en)); setFotoUri(comida.foto_url ? obtenerUrlImagen(comida.foto_url) : null); setFotoBase64(null); setMostrarFormulario(true); };
  
  const cancelarFormulario = () => { setMostrarFormulario(false); setComidaEditando(null); setFotoUri(null); setFotoBase64(null); setDescripcion(''); setCaloriasComida(''); setProteinasComida(''); setGrasasComida(''); setCarbosComida(''); setUsuarioSeleccionado(null); setFechaSeleccionada(new Date()); setResultadosBusqueda([]); };
  
  const guardarRegistro = async () => {
    if (!descripcion || !caloriasComida || !usuarioSeleccionado) return Alert.alert('Faltan datos', 'Rellena qué es, las calorías y quién se lo come.');
    if (isNaN(parseInt(caloriasComida)) || parseInt(caloriasComida) < 0) return Alert.alert('Dato incorrecto', 'Las calorías deben ser un número válido.');
    setSubiendo(true);
    try {
      let rutaFoto: string | null = comidaEditando ? comidaEditando.foto_url : null;
      if (fotoBase64) {
        const { data: uploadData, error: uploadError } = await supabase.storage.from('comidas').upload(`${Date.now()}.jpg`, decode(fotoBase64), { contentType: 'image/jpeg' });
        if (uploadError) throw uploadError;
        rutaFoto = uploadData.path;
      }
      const payload = { usuario_id: usuarioSeleccionado, descripcion, calorias: parseInt(caloriasComida), proteinas_g: proteinasComida ? parseInt(proteinasComida) : 0, grasas_g: grasasComida ? parseInt(grasasComida) : 0, carbohidratos_g: carbosComida ? parseInt(carbosComida) : 0, foto_url: rutaFoto, creado_en: fechaSeleccionada.toISOString() };
      
      if (comidaEditando) await supabase.from('comidas').update(payload).eq('id', comidaEditando.id);
      else await supabase.from('comidas').insert([payload]);
      
      Alert.alert(comidaEditando ? '¡Actualizado! ✏️' : '¡Añadido! 🍽️', 'Registro guardado.');
      cancelarFormulario();
    } catch (error: any) { Alert.alert('Error al guardar', error.message); } finally { setSubiendo(false); }
  };

  const borrarComida = async (comidaId: string) => {
    Alert.alert('Borrar registro', '¿Seguro que quieres borrar este plato del diario?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          const copiaAnterior = historialComidas;
          setHistorialComidas((actual) => actual.filter((c) => c.id !== comidaId));
          const { error } = await supabase.from('comidas').delete().eq('id', comidaId);
          if (error) {
            setHistorialComidas(copiaAnterior);
            Alert.alert('Error al borrar', error.message);
          }
        }
      }
    ]);
  };

  if (cargando) return <View style={[styles.container, { justifyContent: 'center' }, modoOscuro && stylesOscuro.container]}><ActivityIndicator size="large" color="#FF5252" /></View>;

  const t = modoOscuro ? stylesOscuro : ({} as any);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView
        style={[styles.container, t.container]}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={refrescando} onRefresh={onRefresh} colors={['#FF5252']} tintColor="#FF5252" />}
      >
        <TouchableOpacity style={styles.toggleModoBtn} onPress={() => setModoOscuro(!modoOscuro)}>
          <Text style={{ fontSize: 20 }}>{modoOscuro ? '☀️' : '🌙'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toggleRecordatorioBtn} onPress={alternarRecordatorio}>
          <Text style={{ fontSize: 20 }}>{recordatorioActivo ? '🔔' : '🔕'}</Text>
        </TouchableOpacity>
        {mostrarPickerRecordatorio && (
          <DateTimePicker
            value={horaRecordatorio}
            mode="time"
            display="default"
            onChange={(e, d) => {
              setMostrarPickerRecordatorio(false);
              if (d) programarRecordatorio(d);
            }}
          />
        )}
        <Text style={[styles.title, t.text]}>El Marcador 📊</Text>
        <Text style={[styles.subtitle, t.textMuted]}>Calorías restantes</Text>

        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: fadeAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
          <View style={styles.cardsContainer}>
            {usuarios.map((user) => {
              const restantes = calcularCaloriasRestantes(user.id, user.objetivo_calorias);
              const macros = calcularMacrosConsumidos(user.id);
              const racha = calcularRacha(user.id, user.objetivo_calorias);
              const medalla = medallaPorPosicion(user.id);
              const logros = obtenerLogros(contadorComidas[user.id] || 0, racha);
              return (
                <View key={user.id} style={[styles.card, t.card]}>
                  {medalla && <Text style={styles.medallaTexto}>{medalla}</Text>}
                  <Text style={[styles.cardName, t.text]}>{user.nombre}</Text>
                  <Text style={[styles.cardKcal, restantes < 0 && { color: '#8B0000' }]}>{restantes}</Text>
                  <Text style={[styles.cardLabel, t.textMuted]}>de {user.objetivo_calorias} kcal</Text>
                  {racha > 0 && (
                    <View style={styles.rachaBox}>
                      <Text style={styles.rachaTexto}>🔥 {racha} {racha === 1 ? 'día' : 'días'}</Text>
                    </View>
                  )}
                  {user.objetivo_proteina_g && (
                    <View style={styles.macrosBox}>
                      <Text style={[styles.macroLine, t.textMuted]}>P: {macros.proteinas}/{user.objetivo_proteina_g}g</Text>
                      <Text style={[styles.macroLine, t.textMuted]}>G: {macros.grasas}/{user.objetivo_grasa_g}g</Text>
                      <Text style={[styles.macroLine, t.textMuted]}>C: {macros.carbohidratos}/{user.objetivo_carbos_g}g</Text>
                    </View>
                  )}
                  {logros.length > 0 && <Text style={styles.logrosTexto}>{logros.join(' ')}</Text>}
                </View>
              );
            })}
          </View>
        </Animated.View>

        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 30, marginBottom: 20 }}>
          <TouchableOpacity onPress={() => router.push('/progreso')}><Text style={{ color: '#4A90D9', fontWeight: '600', fontSize: 16 }}>📈 Progreso</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/perfil')}><Text style={{ color: '#4A90D9', fontWeight: '600', fontSize: 16 }}>⚙️ Mi Perfil</Text></TouchableOpacity>
        </View>

        {mostrarFormulario && (
          <View style={[styles.formContainer, t.card]}>
            {fotoUri && <Image source={{ uri: fotoUri }} style={styles.previewImage} />}

            {/* SECCIÓN DEL BUSCADOR INTELIGENTE */}
            <View style={styles.searchSection}>
              <Text style={styles.label}>🔍 Autocompletar datos</Text>
              
              {/* Pestañas Súper / Casero */}
              <View style={styles.tabContainer}>
                <TouchableOpacity style={[styles.tabBtn, tipoBusqueda === 'super' && styles.tabBtnActive]} onPress={() => { setTipoBusqueda('super'); setResultadosBusqueda([]); }}>
                  <Text style={tipoBusqueda === 'super' ? styles.tabTextActive : styles.tabText}>🛒 Súper (Marcas)</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tabBtn, tipoBusqueda === 'casero' && styles.tabBtnActive]} onPress={() => { setTipoBusqueda('casero'); setResultadosBusqueda([]); }}>
                  <Text style={tipoBusqueda === 'casero' ? styles.tabTextActive : styles.tabText}>🍲 Casero (IA)</Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput 
                  style={[styles.input, { flex: 1, marginBottom: 0 }]} 
                  placeholder={tipoBusqueda === 'super' ? "Ej: Leche Pascual..." : "Ej: Guiso de patatas..."}
                  value={queryBuscador} 
                  onChangeText={setQueryBuscador} 
                />
                {queryBuscador.length > 0 && (
                  <TouchableOpacity style={styles.clearBtn} onPress={() => { setQueryBuscador(''); setResultadosBusqueda([]); }}>
                    <Text style={styles.clearBtnText}>✕</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.searchBtn} onPress={buscarAlimentoEnAPI}>
                  <Text style={styles.searchBtnText}>Buscar</Text>
                </TouchableOpacity>
              </View>

              {buscandoAlimentos && <ActivityIndicator style={{ marginTop: 15 }} color="#FF5252" />}
              
              {resultadosBusqueda.length > 0 && (
                <ScrollView horizontal style={styles.resultsScroll} showsHorizontalScrollIndicator={false}>
                  {resultadosBusqueda.map((prod, index) => (
                    <TouchableOpacity key={index} style={styles.resultCard} onPress={() => seleccionarAlimentoDeLaAPI(prod)}>
                      {prod.esCasero ? (
                        <View style={[styles.resultImage, { justifyContent: 'center', alignItems: 'center' }]}><Text style={{fontSize: 20}}>🤖</Text></View>
                      ) : (
                        prod.imagen && <Image source={{ uri: prod.imagen }} style={styles.resultImage} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.resultName} numberOfLines={1}>{prod.nombre}</Text>
                        <Text style={styles.resultCal}>🔥 {Math.round(prod.calorias)} kcal {prod.esCasero ? '(Ración)' : '/ 100g'}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
            </View>
            <View style={styles.divider} />

            <Text style={styles.label}>¿Qué plato es?</Text>
            <TextInput style={styles.input} placeholder="Ej: Pizza casera" value={descripcion} onChangeText={setDescripcion} />
            <Text style={styles.label}>Calorías estimadas</Text>
            <TextInput style={styles.input} placeholder="Ej: 450" keyboardType="numeric" value={caloriasComida} onChangeText={setCaloriasComida} />
            <Text style={styles.label}>Macros (opcional)</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Prot. (g)" keyboardType="numeric" value={proteinasComida} onChangeText={setProteinasComida} />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Grasa (g)" keyboardType="numeric" value={grasasComida} onChangeText={setGrasasComida} />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Carbos (g)" keyboardType="numeric" value={carbosComida} onChangeText={setCarbosComida} />
            </View>
            <Text style={styles.label}>Fecha</Text>
            <TouchableOpacity style={styles.input} onPress={() => setMostrarPicker(true)}><Text>{fechaSeleccionada.toLocaleDateString('es-ES')}</Text></TouchableOpacity>
            {mostrarPicker && <DateTimePicker value={fechaSeleccionada} mode="date" display="default" maximumDate={new Date()} onChange={(e, d) => { setMostrarPicker(false); if (d) setFechaSeleccionada(d); }} />}
            <Text style={styles.label}>¿Quién se lo come?</Text>
            <View style={styles.selectorContainer}>
              {usuarios.map((u) => (
                <TouchableOpacity key={u.id} style={[styles.userBtn, usuarioSeleccionado === u.id && styles.userBtnActivo]} onPress={() => setUsuarioSeleccionado(u.id)}>
                  <Text style={[styles.userBtnText, usuarioSeleccionado === u.id && { color: 'white' }]}>{u.nombre}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.saveBtn} onPress={guardarRegistro} disabled={subiendo}>
              {subiendo ? <ActivityIndicator color="white" /> : <Text style={styles.saveBtnText}>{comidaEditando ? 'Guardar cambios' : 'Registrar en el Diario'}</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={cancelarFormulario}><Text style={styles.cancelBtnText}>Cancelar</Text></TouchableOpacity>
          </View>
        )}

        {!mostrarFormulario && usuarios.length > 0 && historialComidas.length === 0 && (
          <View style={styles.estadoVacio}>
            <Text style={{ fontSize: 40 }}>🍽️</Text>
            <Text style={styles.estadoVacioTexto}>Aún no hay comidas registradas.{'\n'}Pulsa el botón + para añadir la primera.</Text>
          </View>
        )}

        {!mostrarFormulario && historialComidas.length > 0 && (
          <View style={styles.feedContainer}>
            <Text style={[styles.feedTitle, t.text]}>Diario de comidas 📸</Text>
            {historialComidas.map((comida, idx) => {
              const autor = usuarios.find(u => u.id === comida.usuario_id)?.nombre || 'Desconocido';
              return (
                <Animated.View key={comida.id} style={[styles.postContainer, t.card, idx === 0 && { opacity: fadeAnim }]}>
                  {comida.foto_url ? <Image source={{ uri: obtenerUrlImagen(comida.foto_url) }} style={styles.postImage} /> : <View style={[styles.postImage, styles.postImagePlaceholder]}><Text style={{ fontSize: 40 }}>🍽️</Text></View>}
                  <View style={styles.postInfo}>
                    <Text style={[styles.postTitle, t.text]}>{comida.descripcion}</Text>
                    <Text style={styles.postCalories}>🔥 -{comida.calorias} kcal</Text>
                    <Text style={[styles.postAuthor, t.textMuted]}>Comido por: {autor}</Text>
                    <Text style={[styles.postAuthor, t.textMuted]}>{new Date(comida.creado_en).toLocaleDateString('es-ES')}</Text>
                    <View style={{ flexDirection: 'row', gap: 20, marginTop: 8 }}>
                      <TouchableOpacity onPress={() => editarComida(comida)}><Text style={{ color: '#4A90D9', fontSize: 13 }}>✏️ Editar</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => borrarComida(comida.id)}><Text style={{ color: '#B71C1C', fontSize: 13 }}>🗑️ Borrar</Text></TouchableOpacity>
                    </View>
                  </View>
                </Animated.View>
              );
            })}
            {hayMasComidas && (
              <TouchableOpacity style={styles.cargarMasBtn} onPress={cargarMasComidas} disabled={cargandoMas}>
                {cargandoMas ? <ActivityIndicator color="#FF5252" /> : <Text style={styles.cargarMasText}>Cargar más</Text>}
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {!mostrarFormulario && (
        <TouchableOpacity style={styles.fab} onPress={elegirOrigenFoto}><Text style={styles.fabIcon}>+</Text></TouchableOpacity>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  // FONDOS Y ESTRUCTURA GENERAL (Estilo Apple Health)
  container: { flex: 1, backgroundColor: '#F2F2F7', paddingTop: 60, paddingHorizontal: 20 },
  title: { fontSize: 34, fontWeight: '800', color: '#1C1C1E', textAlign: 'left', marginBottom: 5, letterSpacing: -0.5 },
  subtitle: { fontSize: 17, fontWeight: '500', color: '#8E8E93', textAlign: 'left', marginBottom: 25 },
  
  // TARJETAS DEL MARCADOR (Neumorfismo suave)
  cardsContainer: { flexDirection: 'row', justifyContent: 'space-between', gap: 15, marginBottom: 25 },
  card: { 
    flex: 1, 
    backgroundColor: '#FFFFFF', 
    padding: 20, 
    borderRadius: 24, 
    alignItems: 'center',
    // Sombra premium iOS
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2 
  },
  cardName: { fontSize: 18, fontWeight: '700', color: '#1C1C1E', marginBottom: 8 },
  cardKcal: { fontSize: 32, fontWeight: '900', color: '#FF3B30', letterSpacing: -1 },
  cardLabel: { fontSize: 13, fontWeight: '500', color: '#8E8E93', marginTop: 4 },
  
  // MACROS Y RACHAS
  macrosBox: { marginTop: 15, width: '100%', backgroundColor: '#F2F2F7', padding: 10, borderRadius: 12, alignItems: 'center' },
  macroLine: { fontSize: 12, fontWeight: '600', color: '#3A3A3C', marginVertical: 2 },
  rachaBox: { marginTop: 10, backgroundColor: '#FFF0F0', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  rachaTexto: { fontSize: 13, fontWeight: '700', color: '#FF3B30' },
  medallaTexto: { position: 'absolute', top: -12, right: -8, fontSize: 28, textShadowColor: 'rgba(0,0,0,0.1)', textShadowOffset: {width: 0, height: 2}, textShadowRadius: 4 },
  logrosTexto: { marginTop: 10, fontSize: 18 },

  // BOTONES SUPERIORES (Estilo píldora)
  toggleModoBtn: { position: 'absolute', top: 60, right: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 3, zIndex: 10 },
  toggleRecordatorioBtn: { position: 'absolute', top: 60, right: 75, width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 3, zIndex: 10 },

  // DIARIO DE COMIDAS (Feed más elegante)
  feedContainer: { marginTop: 10 },
  feedTitle: { fontSize: 22, fontWeight: '700', color: '#1C1C1E', marginBottom: 15, letterSpacing: -0.5 },
  postContainer: { 
    backgroundColor: '#FFFFFF', 
    borderRadius: 24, 
    overflow: 'hidden', 
    marginBottom: 20, 
    shadowColor: '#000', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 
  },
  postImage: { width: '100%', height: 220 },
  postImagePlaceholder: { backgroundColor: '#F2F2F7', justifyContent: 'center', alignItems: 'center', height: 160 },
  postInfo: { padding: 20 },
  postTitle: { fontSize: 19, fontWeight: '700', color: '#1C1C1E', marginBottom: 4 },
  postCalories: { fontSize: 17, fontWeight: '800', color: '#FF3B30', marginTop: 2 },
  postAuthor: { fontSize: 14, fontWeight: '500', color: '#8E8E93', marginTop: 6 },
  
  // FORMULARIO Y BUSCADOR (Más limpio)
  formContainer: { backgroundColor: '#FFFFFF', padding: 24, borderRadius: 24, marginTop: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 },
  label: { fontSize: 15, fontWeight: '600', color: '#3A3A3C', marginBottom: 10, marginTop: 15, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: '#F2F2F7', paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, fontSize: 17, color: '#1C1C1E', marginBottom: 5 },
  
  // BOTÓN FLOTANTE (FAB - Estilo Apple)
  fab: { position: 'absolute', bottom: 40, right: 25, backgroundColor: '#007AFF', width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center', shadowColor: '#007AFF', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 },
  fabIcon: { fontSize: 32, color: 'white', fontWeight: '300', bottom: 2 },

  // RESTO DE ESTILOS (Mantenemos la estructura interna de los botones del buscador)
  previewImage: { width: '100%', height: 200, borderRadius: 16, marginBottom: 15 },
  searchSection: { backgroundColor: '#F2F2F7', padding: 16, borderRadius: 16, marginBottom: 10 },
  tabContainer: { flexDirection: 'row', marginBottom: 15, backgroundColor: '#E5E5EA', borderRadius: 12, padding: 4 },
  tabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  tabBtnActive: { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOffset: {width: 0, height: 1}, shadowOpacity: 0.1, shadowRadius: 2, elevation: 1 },
  tabText: { color: '#8E8E93', fontWeight: '600', fontSize: 14 },
  tabTextActive: { color: '#1C1C1E', fontWeight: '700', fontSize: 14 },
  searchBtn: { backgroundColor: '#007AFF', paddingHorizontal: 18, borderRadius: 14, justifyContent: 'center' },
  searchBtnText: { color: 'white', fontWeight: '700', fontSize: 15 },
  clearBtn: { backgroundColor: '#E5E5EA', width: 44, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  clearBtnText: { color: '#8E8E93', fontSize: 18, fontWeight: 'bold' },
  resultsScroll: { marginTop: 15, paddingBottom: 10 },
  resultCard: { flexDirection: 'row', backgroundColor: '#FFFFFF', padding: 12, borderRadius: 16, marginRight: 12, alignItems: 'center', width: 260, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 5 },
  resultImage: { width: 48, height: 48, borderRadius: 12, marginRight: 12, backgroundColor: '#F2F2F7' },
  resultName: { fontSize: 15, fontWeight: '700', color: '#1C1C1E' },
  resultCal: { fontSize: 13, fontWeight: '600', color: '#8E8E93', marginTop: 4 },
  divider: { height: 1, backgroundColor: '#E5E5EA', marginVertical: 20 },
  selectorContainer: { flexDirection: 'row', gap: 10, marginTop: 5 },
  userBtn: { flex: 1, padding: 14, borderRadius: 14, backgroundColor: '#F2F2F7', alignItems: 'center' },
  userBtnActivo: { backgroundColor: '#007AFF' },
  userBtnText: { fontSize: 16, fontWeight: '600', color: '#8E8E93' },
  saveBtn: { backgroundColor: '#1C1C1E', padding: 18, borderRadius: 16, alignItems: 'center', marginTop: 30 },
  saveBtnText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  cancelBtn: { padding: 16, alignItems: 'center', marginTop: 5 },
  cancelBtnText: { color: '#FF3B30', fontSize: 17, fontWeight: '600' },
  cargarMasBtn: { padding: 18, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, marginTop: 10, shadowColor: '#000', shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.05, shadowRadius: 5 },
  cargarMasText: { color: '#007AFF', fontWeight: '700', fontSize: 16 },
  estadoVacio: { alignItems: 'center', marginTop: 60, paddingHorizontal: 20 },
  estadoVacioTexto: { color: '#8E8E93', fontSize: 16, textAlign: 'center', marginTop: 15, lineHeight: 24, fontWeight: '500' },
});

// OSCURO PREMIUM
const stylesOscuro = StyleSheet.create({
  container: { backgroundColor: '#000000' },
  card: { backgroundColor: '#1C1C1E' },
  text: { color: '#FFFFFF' },
  textMuted: { color: '#8E8E93' },
});